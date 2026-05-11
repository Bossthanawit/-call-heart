# Call Heart — VoiceBot API

ระบบโทรออกอัตโนมัติเพื่อยืนยันการเข้าร่วมงาน โดยใช้ BOTNOI VoiceBot API

---

## สิ่งที่ต้องติดตั้งก่อน

- [Node.js](https://nodejs.org/) v18+
- npm (มาพร้อม Node.js)

---

## วิธี Setup (ครั้งแรก)

```bash
# 1. Clone repo
git clone <repo-url>
cd call-heart

# 2. ติดตั้ง dependencies
npm install

# 3. สร้างไฟล์ .env จาก template
cp .env.example .env
```

เปิด `.env` แล้วใส่ค่าของจริง:

```
BOTNOI_API_KEY=<ขอ key จากเจ้าของ project>
PORT=3000
```

> API key ขอได้จาก [voice.botnoi.ai/developer/api](https://voice.botnoi.ai/developer/api)

---

## รัน Server

```bash
npm run dev
```

Server จะขึ้นที่ `http://localhost:3000`

---

## Endpoints

| Method | Path | คำอธิบาย |
|--------|------|-----------|
| GET | `/health` | เช็คว่า server ทำงานอยู่ |
| POST | `/voicebot/template` | สร้าง call template (ทำครั้งเดียวต่องาน) |
| POST | `/voicebot/call` | โทรออกหาแขก 1 คน |

### POST `/voicebot/template`

```json
{
  "event_name": "Tech Summit 2025",
  "speaker_id": "2"
}
```

Response: `{ "template_id": "...", "event_name": "...", "message": "..." }`

### POST `/voicebot/call`

```json
{
  "phone": "0812345678",
  "template_id": "<จาก template endpoint>",
  "event_date": "2025-06-01",
  "event_time": "13:00"
}
```

Response: `{ "outbound_id": "...", "phone": "...", "message": "..." }`

---

## Flow การทำงาน

```
สร้าง template (1 ครั้ง/งาน)
        ↓
โทรออกทีละคน (ใช้ template_id เดิม)
        ↓
BOTNOI จัดการ TTS + DTMF + fallback ให้อัตโนมัติ
        ↓
ผลโทร → Webhook (ต้องการ public URL เช่น ngrok)
```

---

## สิ่งที่ยังต้องทำ (W3/W4)

- [ ] เติม VoiceBot coins ที่ BOTNOI dashboard
- [ ] ติดตั้ง ngrok + เพิ่ม `POST /webhook` endpoint
- [ ] ทดสอบ end-to-end จริง
