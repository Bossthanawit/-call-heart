import express, { Request, Response, NextFunction } from "express";
import * as dotenv from "dotenv";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

dotenv.config();

const WEBHOOK_LOG = path.join(process.cwd(), "webhook.log");
console.log("Webhook log path:", WEBHOOK_LOG);
function logWebhook(line: string) {
  const entry = `[${new Date().toISOString()}] ${line}\n`;
  try {
    fs.appendFileSync(WEBHOOK_LOG, entry);
  } catch (e) {
    console.error("logWebhook write error:", e);
  }
  process.stdout.write(line + "\n");
}

const app = express();
app.use(express.json());

const BOTNOI_VB_BASE_URL = "https://api-voice.botnoi.ai/api/voicebot";

function botnoiHeaders(apiKey: string) {
  return { "botnoi-token": apiKey, "Content-Type": "application/json", "accept": "application/json" };
}

// --- GET /health ---
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok", service: "Call Heart API", ts: new Date().toISOString() });
});

// --- POST /voicebot/template ---
// สร้าง call template ครั้งเดียวต่องาน — BOTNOI จัดการ TTS/DTMF/fallback เอง
app.post("/voicebot/template", async (req: Request, res: Response) => {
  const { event_name = "อีเวนท์คอนเฟิร์ม", speaker_id = "5" } = req.body as {
    event_name?: string;
    speaker_id?: string;
  };

  const apiKey = process.env.BOTNOI_API_KEY;
  if (!apiKey) { res.status(500).json({ error: "BOTNOI_API_KEY not configured" }); return; }

  const payload = {
    message:          `สวัสดีครับ นี่คือระบบแจ้งเตือนอัตโนมัติจากทีมงาน ${event_name} ขณะนี้โทรมาเพื่อยืนยันการเข้าร่วมงานของคุณ คุณสะดวกไปร่วมงานไหมครับ`,
    confirm_message:  `ขอบคุณมากครับ ขอบคุณที่ยืนยันนะครับ เราจะส่งรายละเอียดงานให้ทางข้อความอีกครั้งนะครับ แล้วพบกันในงานครับ สวัสดีครับ`,
    decline_message:  `ขอบคุณที่แจ้งให้ทราบนะครับ หากเปลี่ยนใจหรือต้องการสอบถามเพิ่มเติม สามารถติดต่อกลับมาได้เลยนะครับ ขอบคุณครับ สวัสดีครับ`,
    fallback_message: `ขออภัยด้วยนะครับ ดูเหมือนยังไม่ได้รับการยืนยัน เดี๋ยวจะติดต่อกลับใหม่อีกครั้งนะครับ ขอบคุณครับ สวัสดีครับ`,
    org_name:         event_name,
    speaker_id,
  };

  try {
    const upstream = await fetch(`${BOTNOI_VB_BASE_URL}/confirm/create_template`, {
      method: "POST",
      headers: botnoiHeaders(apiKey),
      body: JSON.stringify(payload),
    });
    const data = await upstream.json() as Record<string, unknown>;
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: "BOTNOI_VB_ERR", detail: data });
      return;
    }
    res.status(201).json({ template_id: data.template_id, event_name, message: data.message });
  } catch (err) {
    res.status(502).json({ error: "NETWORK_ERR", message: (err as Error).message });
  }
});

// --- POST /voicebot/call ---
// โทรออกหาแขก 1 คน — ต้องมี template_id จาก /voicebot/template ก่อน
app.post("/voicebot/call", async (req: Request, res: Response) => {
  const { phone, template_id, event_date = "-", event_time = "-" } = req.body as {
    phone?: string;
    template_id?: string;
    event_date?: string;
    event_time?: string;
  };

  if (!phone || !template_id) {
    res.status(400).json({ error: "phone and template_id required" });
    return;
  }

  const apiKey = process.env.BOTNOI_API_KEY;
  if (!apiKey) { res.status(500).json({ error: "BOTNOI_API_KEY not configured" }); return; }

  const payload = {
    "Tel. Number":      phone,
    "Appointment Date": event_date,
    "Appointment Time": event_time,
    "template_id":      template_id,
  };

  try {
    const upstream = await fetch(`${BOTNOI_VB_BASE_URL}/confirm/call`, {
      method: "POST",
      headers: botnoiHeaders(apiKey),
      body: JSON.stringify(payload),
    });
    const data = await upstream.json() as Record<string, unknown>;
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: "BOTNOI_VB_ERR", detail: data });
      return;
    }
    res.status(201).json({ outbound_id: data.outbound_id, phone, message: data.message });
  } catch (err) {
    res.status(502).json({ error: "NETWORK_ERR", message: (err as Error).message });
  }
});

// --- POST /webhook ---
// รับผลการโทรจาก BOTNOI หลังจบสาย
// Payload: { outbound_id, org_name, phone_number, appointment_date, appointment_time,
//            status ("completed"), action ("Confirm"|"Decline"|...), outbound_start,
//            conversation_log, audio_url }
app.post("/webhook", (req: Request, res: Response) => {
  const payload = req.body as Record<string, unknown>;

  logWebhook("[WEBHOOK] raw payload: " + JSON.stringify(payload));

  // ตอบ 200 ก่อนเสมอ — BOTNOI retry ถ้าไม่ได้รับ 2xx
  res.status(200).json({ received: true });

  const outboundId = String(payload.outbound_id ?? "(unknown)");
  const phone      = String(payload.phone_number  ?? "(unknown)");
  const action     = String(payload.action        ?? "(unknown)");
  const audioUrl   = String(payload.audio_url     ?? "");

  const ACTION_MAP: Record<string, string> = {
    confirm:    "ยืนยันแล้ว ✅",
    yes:        "ยืนยันแล้ว ✅",
    decline:    "ไม่เข้าร่วม ❌",
    no:         "ไม่เข้าร่วม ❌",
    no_answer:  "ไม่รับสาย 📵",
    voicemail:  "Voicemail 📼",
    no_response:"ไม่มีการตอบสนอง ⏳",
  };

  const mapped = ACTION_MAP[action.toLowerCase()] ?? `(unmapped action: ${action})`;
  logWebhook(`[WEBHOOK] outbound_id=${outboundId} | phone=${phone} | action=${action} → ${mapped}`);
  if (audioUrl) logWebhook(`[WEBHOOK] audio_url=${audioUrl}`);
});

// --- 404 fallback ---
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "endpoint not found" });
});

// --- Error handler ---
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "internal server error" });
});

const PORT = process.env.PORT ?? 3000;
app.listen(PORT, () => {
  console.log(`✅ Call Heart API running on http://localhost:${PORT}`);
  console.log(`   POST /voicebot/template`);
  console.log(`   POST /voicebot/call`);
  console.log(`   GET  /health`);
});
