# BillScope — SLAY HACKS 2026 Submission (PREP ONLY — NOT SUBMITTED)

**Status: prep complete. Nothing has been submitted to Devpost.**
Deadline: **Mon 8 Dec 2026 05:00 Bangkok** (7 Dec 17:00 EST).
Submit from the user's Devpost account (Techfrontiers) — the form itself is
filled by the user / parent agent with a browser, after the user approves
the text below.

## Links (verified 1 Dec 2026)

| What | Link |
|---|---|
| Live demo | https://billscope.sydear.space/ — live AI, no login, mock banner gone |
| GitHub source | https://github.com/Techfrontiers/billscope |
| Demo video (file) | `billscope-demo.mp4` in this repo — 2:10, 1280×720, English narration |
| Demo video (link) | **TODO — upload `billscope-demo.mp4` to YouTube as Unlisted, paste the link here and in the Devpost form** |
| Screenshots | `screenshots/1-extracted-bill.png`, `2-due-soon-badge.png`, `3-duplicate-warning.png`, `4-monthly-chart.png` |

## Devpost form — paste-ready English

### Project name
BillScope

### Tagline (one line)
Your bills, read only when you say so.

### Inspiration / Problem
Bills arrive everywhere — LINE, Instagram, WhatsApp, email, paper — and
there is no single place where they land. Amounts and due dates get lost,
so people pay late, or pay the same bill twice. The tools that do read
bills either only understand one country's bank slips, or they want full
access to your inbox — and the trustworthy AI APIs behind them cost tens
or hundreds of dollars a month, which most people will not pay.

### What it does
BillScope turns a photo of a bill into a saved entry: amount, currency,
due date, and what the bill is for. Every bill gets a tag (Rent,
Utilities, Internet, Subscription, Healthcare, Other) and a one-line
plain-language reason explaining what it is and why it is paid. Saved
bills show Due soon / Overdue / Paid badges, a Due soon section lists
what needs attention first, Mark paid moves a bill out of the due list,
a duplicate warning catches a bill you are about to pay twice, and a
monthly spending chart breaks totals down by tag. Everything is editable
before saving — the AI's reading is a draft, not a verdict.

### How we built it / AI implementation
A zero-dependency Node.js server plus a plain HTML/JS frontend — no
framework, no build step, no third-party AI API. Bill images go to the
builder's own self-hosted gateway (OpenAI-compatible chat completions),
where a vision model reads the amount, due date and description and, in
the same call, picks a tag from a fixed list and writes one plain-language
reason sentence. A deterministic keyword fallback covers any unusable AI
answer, and without a gateway key the demo runs in clearly-labelled mock
mode. All reminders, duplicate checks and charts are computed on-device
from the saved bills — no network calls at all.

### Responsible AI / privacy (why this is different)
BillScope reads **only** the bill images the user uploads — never an
inbox, never a camera roll. The AI reading switch is visible on the page
with plain-language status, and turning it OFF sends nothing anywhere
(verified: zero extraction requests while OFF). The model runs through
the builder's own gateway, so no bill image is ever sent to a big AI
vendor. The reference for this design is Thailand's "เหมียวจด" (KBTG),
which reads only bank slips inside the banking app — BillScope extends
the same principle to bills of any language, from any channel.

### Challenges
The hard part was trust: an AI that misreads a due date costs real
money. So every extracted field stays editable, the tag and reason can
be corrected, and the app never claims a reading it did not make — mock
mode says so on the banner, live mode says which model read it.

### What's next
Multi-channel intake (LINE / email / API upload), recurring-bill
detection across months, and a phone app wrapper around the same
gateway — the privacy rules stay the same.

### Built with
Node.js, vanilla JavaScript, SVG, Playwright (verification), self-hosted
AI gateway (OpenAI-compatible chat completions, vision model).

## Verification behind every claim above

- Round 1: 25/25 Playwright checks, twice (upload + extraction + AI OFF).
- Round 2: 34/34 checks, twice (tags + reasons + edit-in-place).
- Round 3: 71/71 checks, twice, re-run independently (due badges,
  mark paid, duplicate warning, monthly chart).
- Live demo verified through the public URL 1 Dec: all 3 sample bills
  extract live — electric $86.40 due 2026-12-15, internet $49.99 due
  2026-12-20, rent $1,250.00 due 2026-12-05 — with AI-suggested tags
  and reasons. Demo video (2:10) is a real screen recording of the
  live demo, English narration throughout.
- See ROUND1/2/3/4-REPORT.md in the repo for the full evidence.

## Pre-submit checklist (for the user / parent agent)

- [ ] Upload `billscope-demo.mp4` to YouTube (Unlisted) → paste link above + in the Devpost video field
- [ ] Upload the 4 screenshots from `screenshots/` to the Devpost form
- [ ] Paste the English text above into the Devpost fields; read the Thai summary below first
- [ ] Confirm demo link https://billscope.sydear.space/ opens and extracts a sample bill live
- [ ] Submit before **Mon 8 Dec 2026 05:00 Bangkok**

---

## สรุปภาษาไทย (ให้อนุมัติก่อนส่ง)

**BillScope คืออะไร:** แอปอ่านรูปบิลแล้วจดเป็นรายการ — ยอดเงิน, สกุลเงิน,
วันครบกำหนด, แปะป้ายว่าค่าอะไร (ค่าเช่า/ค่าไฟ/ค่าเน็ต/…) พร้อมเขียน
เหตุผลสั้นๆ ภาษาบ้านๆ ว่า "นี่คือค่าอะไร ทำไมต้องจ่าย" แล้วมีแจ้งเตือน
บิลใกล้ครบกำหนด, เตือนว่ากำลังจะจ่ายซ้ำ, กดจ่ายแล้วได้, กับกราฟรายเดือน
แยกตามป้าย

**ปัญหาที่แก้:** บิลกระจัดกระจายทุกช่องทาง (LINE, IG, WhatsApp, อีเมล)
ยอดกับวันครบกำหนดหาย เลยจ่ายช้าหรือจ่ายซ้ำ ส่วนเครื่องมือที่มีอยู่
อ่านได้แค่สลิปธนาคารไทย หรือไม่ก็ขอเข้าถึงอีเมลทั้งหมด แถมค่า API แพง

**AI ใช้ยังไง:** รูปบิลส่งไปที่เกตเวย์ของเราเอง (ไม่ได้ส่งให้บริษัท AI
ใหญ่) โมเดลอ่านยอด+วันครบกำหนด+แปะป้าย+เขียนเหตุผลในครั้งเดียว
ถ้า AI ตอบมาใช้ไม่ได้ มีกฎสำรองแบบตายตัวรองรับ ถ้าไม่มีคีย์ก็เป็น
โหมดจำลองที่เขียนบอกชัดๆ ว่าไม่ใช่ของจริง

**เรื่องความเป็นส่วนตัว (จุดขายหลัก):** อ่านเฉพาะรูปบิลที่ผู้ใช้
อัปโหลดมาเท่านั้น ไม่ล้วงอีเมล ไม่แตะรูปอื่น มีสวิตช์เปิด-ปิด AI
ให้เห็นชัด ปิดแล้วไม่มีอะไรส่งออกไปเลย (พิสูจน์แล้วว่าไม่มี request
ออกไปตอนปิด) ต้นแบบไอเดียนี้คือ "เหมียวจด" ของ KBTG ที่อ่านแค่สลิป
ในแอปธนาคาร

**ของที่ส่ง:** เดโมเปิดได้จริงที่ https://billscope.sydear.space/
(ของจริง ไม่ใช่โหมดจำลอง) โค้ดที่
https://github.com/Techfrontiers/billscope วิดีโอสาธิต 2:10 นาที
ภาษาอังกฤษ กับสกรีนช็อต 4 ภาพ

**ยังต้องทำก่อนกดส่ง:** อัปโหลดวิดีโอขึ้น YouTube แบบ Unlisted แล้ว
เอาลิงก์มาใส่ในฟอร์ม กับอัปโหลดสกรีนช็อต 4 ภาพ — ส่งก่อน
**จันทร์ 8 ธ.ค. 05:00 น.**
