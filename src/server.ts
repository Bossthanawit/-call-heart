import express, { Request, Response, NextFunction } from "express";
import * as dotenv from "dotenv";

dotenv.config();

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
  const { event_name = "Call Heart", speaker_id = "2" } = req.body as {
    event_name?: string;
    speaker_id?: string;
  };

  const apiKey = process.env.BOTNOI_API_KEY;
  if (!apiKey) { res.status(500).json({ error: "BOTNOI_API_KEY not configured" }); return; }

  const payload = {
    message:          `สวัสดีครับ นี่คือระบบแจ้งเตือนอัตโนมัติจากทีมงาน ${event_name} ขณะนี้โทรมาเพื่อยืนยันการเข้าร่วมงานของคุณ กรุณากด 1 เพื่อยืนยันว่าจะเข้าร่วม หรือกด 2 หากไม่สะดวก`,
    confirm_message:  `ขอบคุณมากครับ ได้รับการยืนยันเรียบร้อยแล้ว เราจะส่งรายละเอียดงานให้ทางข้อความอีกครั้ง ขอบคุณและพบกันในงานครับ สวัสดีครับ`,
    decline_message:  `ได้รับทราบครับ ขอบคุณที่แจ้งให้ทราบ หากเปลี่ยนใจสามารถติดต่อทีมงานได้โดยตรงครับ ขอบคุณครับ สวัสดีครับ`,
    fallback_message: `ขออภัยครับ ไม่สามารถรับการยืนยันได้ในขณะนี้ ทีมงานจะติดต่อกลับในภายหลังครับ สวัสดีครับ`,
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
