# Call Heart — API Specification
**Version:** 1.0.0-draft  
**Owner:** Data Science  
**Status:** W1 Draft — ส่ง Agent Builder

---

## 1. Overview

**Call Heart** คือระบบโทรออกอัตโนมัติสำหรับยืนยันการเข้าร่วมงาน (Event Guest Confirmation VoiceBot)  
Core concept: *"โทรถึงแขกทุกคน ด้วยความใส่ใจ โดยไม่ต้องใช้แรงงานคนโทร"*

```
Dashboard → Telephony/IVR → [BOTNOI TTS] → แขก (Caller)
                                ↑
                แขกตอบ → [DTMF / STT] → [Intent Classifier] → [Dashboard Update]
```

**Tech Stack:** Lovable + Supabase + BOTNOI VoiceBot API

---

## 2. Sequence Diagram — Call Flow (All Scenarios)

```mermaid
sequenceDiagram
    autonumber
    actor Guest as แขก (Caller)
    participant Tel as Telephony/IVR
    participant Bot as Call Heart Bot
    participant TTS as BOTNOI TTS
    participant STT as STT Engine
    participant IC as Intent Classifier
    participant DB as Dashboard (Supabase)

    Note over Tel,DB: ระบบโทรออกอัตโนมัติ — Call Heart initiates call

    Tel->>Guest: Dial out
    Tel->>DB: session/start { caller_id, channel_id }
    DB-->>Tel: session_id

    alt Scenario 4: ไม่มีคนรับสาย (No Answer ≥ 30 วิ)
        Guest--xTel: ไม่รับสาย
        Tel->>DB: status = "ไม่รับสาย 📵"
        DB-->>Tel: schedule retry (next round)

    else Scenario 5: ติด Voicemail
        Tel->>Bot: voicemail_detected = true
        Bot->>TTS: "สวัสดีครับ นี่คือข้อความจากทีมงาน [ชื่องาน] กรุณาติดต่อกลับ..."
        TTS-->>Tel: audio.wav
        Tel->>Guest: เล่นข้อความเสียง
        Tel->>DB: status = "Voicemail 📼"
        Tel->>DB: session/end { end_reason: "voicemail" }

    else คนรับสาย
        Guest->>Tel: รับสาย
        Bot->>TTS: "สวัสดีครับ นี่คือระบบแจ้งเตือนอัตโนมัติจากทีมงาน [ชื่องาน] ขณะนี้โทรมาเพื่อยืนยันการเข้าร่วมงานของคุณ กรุณากด 1 เพื่อยืนยันว่าจะเข้าร่วม หรือกด 2 หากไม่สะดวก"
        TTS-->>Tel: audio.wav
        Tel->>Guest: เล่นเสียงบอท

        loop รอ DTMF / เสียง (max 2 รอบ)
            alt Scenario 1: กด 1 (ยืนยัน)
                Guest->>Tel: DTMF "1"
                Tel->>IC: classify { input_type: "dtmf", dtmf: "1" }
                IC-->>Bot: intent = "confirm" ✅
                Bot->>TTS: "ขอบคุณมากครับ ได้รับการยืนยันเรียบร้อยแล้ว เราจะส่งรายละเอียดงานให้ทางข้อความอีกครั้ง ขอบคุณและพบกันในงานครับ สวัสดีครับ"
                TTS-->>Tel: audio.wav
                Tel->>Guest: เล่นเสียงยืนยัน → วางสาย
                Tel->>DB: status = "ยืนยันแล้ว ✅"
                Tel->>DB: session/end { end_reason: "confirmed" }

            else Scenario 2: กด 2 (ปฏิเสธ)
                Guest->>Tel: DTMF "2"
                Tel->>IC: classify { input_type: "dtmf", dtmf: "2" }
                IC-->>Bot: intent = "decline" ❌
                Bot->>TTS: "ได้รับทราบครับ ขอบคุณที่แจ้งให้ทราบ หากเปลี่ยนใจหรือต้องการข้อมูลเพิ่มเติม สามารถติดต่อทีมงานได้โดยตรงครับ ขอบคุณครับ สวัสดีครับ"
                TTS-->>Tel: audio.wav
                Tel->>Guest: เล่นเสียงปฏิเสธ → วางสาย
                Tel->>DB: status = "ไม่เข้าร่วม ❌"
                Tel->>DB: session/end { end_reason: "declined" }

            else Scenario 6: พูดตอบแทนกดปุ่ม (Speech Fallback)
                Guest->>Tel: พูด เช่น "ไป" / "ไม่ไป"
                Tel->>STT: transcribe(audio)
                STT-->>IC: transcript + confidence
                IC-->>Bot: input_type = "speech" → intent = "unknown" (no DTMF)
                Bot->>TTS: "ขอบคุณครับ เพื่อความแม่นยำ กรุณากด 1 บนแป้นโทรศัพท์เพื่อยืนยัน หรือกด 2 เพื่อปฏิเสธครับ"
                TTS-->>Tel: audio.wav
                Tel->>Guest: ขอให้กดปุ่มซ้ำ
                Note right of Tel: วนกลับรอ DTMF ใหม่

            else Scenario 3: ไม่กดปุ่ม (Timeout ~5 วิ)
                Tel->>IC: classify { input_type: "silence" }
                IC-->>Bot: intent = "no_response"
                Bot->>TTS: "ขออภัยครับ ไม่ได้รับการตอบสนอง กรุณากด 1 เพื่อยืนยัน หรือกด 2 เพื่อปฏิเสธ"
                TTS-->>Tel: audio.wav
                Tel->>Guest: เตือนซ้ำ ครั้งที่ 2

                alt ยังคง Timeout รอบที่ 2
                    Tel->>IC: classify { input_type: "silence", retry_count: 2 }
                    IC-->>Bot: intent = "no_response" (max_retry exceeded)
                    Bot->>TTS: "ขออภัยครับ ไม่สามารถรับการยืนยันได้ในขณะนี้ ทีมงานจะติดต่อกลับในภายหลังครับ สวัสดีครับ"
                    TTS-->>Tel: audio.wav
                    Tel->>Guest: วางสาย
                    Tel->>DB: status = "ไม่มีการตอบสนอง ⏳"
                    Tel->>DB: session/end { end_reason: "max_retry_exceeded" }
                end
            end
        end
    end
```

**Dashboard Status Summary**

| Scenario | เหตุการณ์ | สถานะ Dashboard |
|---------|---------|----------------|
| 1 | รับสาย + กด 1 | ยืนยันแล้ว ✅ |
| 2 | รับสาย + กด 2 | ไม่เข้าร่วม ❌ |
| 3 | รับสาย + ไม่กด (2x timeout) | ไม่มีการตอบสนอง ⏳ |
| 4 | ไม่รับสาย ≥ 30 วิ | ไม่รับสาย 📵 → retry |
| 5 | ติด Voicemail | Voicemail 📼 |
| 6 | พูดแทนกดปุ่ม | loop → Scenario 3 |

---

## 3. Endpoints

### 3.1 Text-to-Speech (BOTNOI TTS)

**POST** `/tts/generate` *(Call Heart API — wraps BOTNOI)*

> Upstream: `https://api-voice.botnoi.ai/openapi/v1/generate_audio`  
> Auth upstream: `Botnoi-Token: <BOTNOI_API_KEY>` (จัดการใน server, caller ไม่ต้องส่ง key)  
> Retry: อัตโนมัติ 2x เมื่อ upstream 5xx

แปลงสคริปต์บอทเป็นเสียงพูดภาษาไทย

**Request**
```json
{
  "text": "สวัสดีครับ นี่คือระบบแจ้งเตือนอัตโนมัติจากทีมงาน [ชื่องาน]...",
  "speaker": "2",
  "speed": 1,
  "type_media": "wav"
}
```

| Field | Type | Required | Note |
|-------|------|----------|------|
| text | string | Yes | สคริปต์บอท (max 500 chars) |
| speaker | string | No | default `"2"` (หญิง) ตาม brand Call Heart |
| speed | float | No | 0.5–2.0, default `1.0` |
| type_media | string | No | `"wav"` หรือ `"mp3"`, default `"wav"` |

**Response**
```json
{
  "audio_url": "https://botnoi-dictionary.s3.amazonaws.com/....wav",
  "duration_sec": null,
  "points_remaining": 1384
}
```

| Field | Type | Note |
|-------|------|------|
| audio_url | string | S3 URL เล่นได้ทันที (มี TTL ~24h) |
| duration_sec | null | BOTNOI ไม่ส่งค่านี้กลับ — ให้ telephony วัดเอง |
| points_remaining | number | BOTNOI points คงเหลือ — monitor ไม่ให้หมด |

**Errors**

| Code | HTTP | เงื่อนไข |
|------|------|---------|
| `TTS_001` | 400 | ไม่ส่ง text หรือ text เกิน 500 chars |
| `TTS_002` | 502 | BOTNOI unavailable หลัง retry 2x |

---

### 3.2 Speech-to-Text (STT)

**POST** `/stt/transcribe`

แปลงเสียงแขกเป็นข้อความ — ใช้เฉพาะ Scenario 6 (speech fallback)

**Request** (multipart/form-data)
```
audio_file: <binary .wav>
language: "th-TH"
sample_rate: 8000
```

**Response**
```json
{
  "transcript": "ไป",
  "confidence": 0.85,
  "alternatives": [
    { "transcript": "ไม่ไป", "confidence": 0.60 }
  ]
}
```

| Field | Type | Note |
|-------|------|------|
| transcript | string | คำที่แขกพูด (best guess) |
| confidence | float | 0.0–1.0 — ต่ำกว่า 0.70 = treat as silence |
| alternatives | array | top-N สำหรับ debug |

---

### 3.3 Intent Classification

**POST** `/intent/classify`

แยก intent จาก DTMF หรือเสียงแขก — rule-based (W2)

**Request**
```json
{
  "session_id": "sess_abc123",
  "input_type": "dtmf",
  "dtmf": "1",
  "text": null,
  "context": {
    "retry_count": 0
  }
}
```

**input_type values**
| Value | ความหมาย |
|-------|---------|
| `"dtmf"` | แขกกดปุ่มตัวเลข |
| `"speech"` | แขกพูดตอบ |
| `"silence"` | ไม่มีการตอบสนองใน 5 วิ |

**Response**
```json
{
  "session_id": "sess_abc123",
  "intent": "confirm",
  "confidence": 1.0,
  "matched_rule": "dtmf:1",
  "action": {
    "type": "update_status",
    "status": "confirmed"
  }
}
```

**Intent List — Call Heart (rule-based)**
| Intent | DTMF trigger | Speech keywords | Action |
|--------|-------------|----------------|--------|
| `confirm` | 1 | "ไป", "ได้", "ยืนยัน", "โอเค" | อัปเดต Dashboard → ยืนยัน ✅ |
| `decline` | 2 | "ไม่ไป", "ไม่ได้", "ปฏิเสธ", "ไม่สะดวก" | อัปเดต Dashboard → ไม่เข้าร่วม ❌ |
| `repeat` | * | "ขอฟังอีกครั้ง", "ทำซ้ำ" | เล่น greeting ซ้ำ |
| `no_response` | — | — (silence) | เตือนซ้ำ → ถ้า max retry = วางสาย |
| `speech_fallback` | — | ทุกคำที่ไม่ใช่ keyword | ขอให้กดปุ่มแทน |

---

### 3.4 Session Management

**POST** `/session/start`

เริ่ม session ใหม่เมื่อ Call Heart โทรออก

**Request**
```json
{
  "caller_id": "+6681xxxxxxx",
  "channel_id": "ch_001",
  "event_name": "งาน [ชื่องาน]",
  "timestamp": "2026-05-11T10:00:00+07:00"
}
```

**Response**
```json
{
  "session_id": "sess_abc123",
  "expires_at": "2026-05-11T10:30:00+07:00"
}
```

---

**POST** `/session/end`

จบ session เมื่อวางสาย — trigger Dashboard update

**Request**
```json
{
  "session_id": "sess_abc123",
  "end_reason": "confirmed",
  "duration_sec": 28
}
```

**end_reason values:** `confirmed`, `declined`, `no_answer`, `voicemail`, `max_retry_exceeded`, `caller_hangup`

---

## 4. Error Codes

| Code | HTTP | ความหมาย | การจัดการ |
|------|------|---------|---------|
| `TTS_001` | 400 | ข้อความยาวเกิน 500 chars | ตัดสคริปต์ก่อนส่ง |
| `TTS_002` | 503 | BOTNOI service unavailable | Retry 2x แล้ว fallback pre-recorded |
| `STT_001` | 422 | Audio format ไม่รองรับ | แปลงเป็น wav 8kHz ก่อนส่ง |
| `STT_002` | 200 | Confidence < 0.70 | Treat as silence → Scenario 3 |
| `INT_001` | 200 | ไม่จับ intent ได้ | speech_fallback → ขอให้กดปุ่ม |
| `SES_001` | 404 | Session not found / expired | เริ่ม session ใหม่ |

---

## 5. Authentication

```
Header: Botnoi-Token: <BOTNOI_API_KEY>
```

- API key เก็บใน environment variable `BOTNOI_API_KEY`
- ห้าม hardcode ใน code
- Key rotation: แจ้ง Ops ทุก 90 วัน

---

## 6. Thresholds & Config

```yaml
call:
  no_answer_timeout_sec: 30    # ไม่รับสายใน 30 วิ = Scenario 4

stt:
  confidence_threshold: 0.70   # ต่ำกว่านี้ = treat as silence
  timeout_sec: 5               # รอเสียงก่อน timeout

intent:
  max_no_response: 2           # ครั้งที่ 2 ยังไม่ตอบ = วางสาย

tts:
  default_speaker: "2"         # เสียงหญิง (brand Call Heart)
  speed: 1.0
  format: "wav"
  sample_rate: 8000
```

---

## 7. Open Questions สำหรับ Agent Builder

- [ ] Telephony platform ใช้อะไร? (ส่งผล audio format / sample rate)
- [ ] DTMF ส่งเข้ามาเป็น event แยก หรือรวมใน audio stream?
- [ ] No answer timeout กำหนดที่ฝั่ง Telephony หรือ Call Heart?
- [ ] มี pre-recorded audio fallback หรือ TTS ทุกครั้ง?
- [ ] Dashboard (Supabase) รับ webhook จาก session/end หรือ polling?

---

## 8. Bot Scripts — ทุก Scenario

> `[ชื่องาน]` = placeholder ที่ระบบดึงจาก Dashboard ก่อนโทร

---

### Scenario 1: คนรับสาย + ยืนยัน (กด 1)

**บอท (เปิดสาย):**
> "สวัสดีครับ นี่คือระบบแจ้งเตือนอัตโนมัติจากทีมงาน [ชื่องาน]
> ขณะนี้โทรมาเพื่อยืนยันการเข้าร่วมงานของคุณ
> กรุณากด 1 เพื่อยืนยันว่าจะเข้าร่วม หรือกด 2 หากไม่สะดวก"

`[ผู้รับกด 1]`

**บอท (ยืนยัน):**
> "ขอบคุณมากครับ ได้รับการยืนยันเรียบร้อยแล้ว
> เราจะส่งรายละเอียดงานให้ทางข้อความอีกครั้ง
> ขอบคุณและพบกันในงานครับ สวัสดีครับ"

**Dashboard:** ยืนยันแล้ว ✅ | `end_reason: confirmed`

---

### Scenario 2: คนรับสาย + ปฏิเสธ (กด 2)

**บอท (เปิดสาย):** *(เหมือน Scenario 1)*

`[ผู้รับกด 2]`

**บอท (ปฏิเสธ):**
> "ได้รับทราบครับ ขอบคุณที่แจ้งให้ทราบ
> หากเปลี่ยนใจหรือต้องการข้อมูลเพิ่มเติม สามารถติดต่อทีมงานได้โดยตรงครับ
> ขอบคุณครับ สวัสดีครับ"

**Dashboard:** ไม่เข้าร่วม ❌ | `end_reason: declined`

---

### Scenario 3: คนรับสาย + ไม่กดปุ่ม (Timeout)

**บอท (เปิดสาย):** *(เหมือน Scenario 1)*

`[รอ ~5 วิ ไม่มีการกด — ครั้งที่ 1]`

**บอท (เตือนครั้งที่ 1):**
> "ขออภัยครับ ไม่ได้รับการตอบสนอง
> กรุณากด 1 เพื่อยืนยัน หรือกด 2 เพื่อปฏิเสธ"

`[รอซ้ำ ~5 วิ ยังไม่กด — ครั้งที่ 2]`

**บอท (จบสาย):**
> "ขออภัยครับ ไม่สามารถรับการยืนยันได้ในขณะนี้
> ทีมงานจะติดต่อกลับในภายหลังครับ สวัสดีครับ"

**Dashboard:** ไม่มีการตอบสนอง ⏳ | `end_reason: max_retry_exceeded`

---

### Scenario 4: ไม่มีคนรับสาย

`[ระบบตรวจจับ: สายไม่ถูกรับภายใน 30 วิ]`

**บอท:** *(ไม่เล่นข้อความ — วางสายอัตโนมัติ)*

**Dashboard:** ไม่รับสาย 📵 | `end_reason: no_answer` → ระบบจะโทรซ้ำในรอบถัดไป

---

### Scenario 5: ติด Voicemail / ระบบตอบรับ

`[ระบบตรวจจับ: voicemail_detected = true]`

**บอท (ฝากข้อความ):**
> "สวัสดีครับ นี่คือข้อความจากทีมงาน [ชื่องาน]
> กรุณาติดต่อกลับเพื่อยืนยันการเข้าร่วมงาน
> หรือรอรับสายในรอบถัดไปครับ ขอบคุณครับ"

**Dashboard:** Voicemail 📼 | `end_reason: voicemail`

---

### Scenario 6: พูดตอบแทนกดปุ่ม (DTMF Fallback)

**บอท (เปิดสาย):** *(เหมือน Scenario 1)*

`[ผู้รับพูด เช่น "ไป" / "ไม่ไป" / "สวัสดี"]`

**บอท (ขอให้กดปุ่ม):**
> "ขอบคุณครับ เพื่อความแม่นยำ
> กรุณากด 1 บนแป้นโทรศัพท์เพื่อยืนยัน หรือกด 2 เพื่อปฏิเสธครับ"

`[รอ DTMF ซ้ำ → ถ้ายังไม่กด → เข้า Scenario 3]`

**Dashboard:** *(ขึ้นอยู่กับ action ถัดไป)*

---

### Script Character Count (สำหรับ BOTNOI TTS limit 500 chars)

| Scenario | Script | จำนวนตัวอักษร |
|---------|--------|--------------|
| 1 — เปิดสาย (greeting) | "สวัสดีครับ นี่คือระบบ..." | ~120 chars |
| 1 — ยืนยัน | "ขอบคุณมากครับ ได้รับการยืนยัน..." | ~90 chars |
| 2 — ปฏิเสธ | "ได้รับทราบครับ ขอบคุณที่แจ้ง..." | ~100 chars |
| 3 — เตือนครั้งที่ 1 | "ขออภัยครับ ไม่ได้รับการตอบสนอง..." | ~70 chars |
| 3 — จบสาย | "ขออภัยครับ ไม่สามารถรับการยืนยัน..." | ~85 chars |
| 5 — Voicemail | "สวัสดีครับ นี่คือข้อความจาก..." | ~100 chars |
| 6 — Fallback | "ขอบคุณครับ เพื่อความแม่นยำ..." | ~80 chars |

ทุก script อยู่ในขอบเขต — ไม่มีจุดเสี่ยง `TTS_001`

---

*Last updated: 2026-05-11 | Project: Call Heart | Contact: Data Science*
