# BillScope

**Your bills, read only when you say so.**

- **Live Demo (live AI, no login):** https://billscope.sydear.space/
- **Demo Video (2:10, English):** [Watch on YouTube (Unlisted)](https://youtu.be/X57bmZvd28g) · file: [`billscope-demo.mp4`](billscope-demo.mp4)
- **Competition:** Built for **SLAY HACKS 2026** (online, solo).

![BillScope live extraction](screenshots/1-extracted-bill.png)

BillScope reads a photo of a bill and turns it into a saved list entry:
amount, currency, due date, and what the bill is for. Every bill also gets
a **tag** (Rent, Utilities, Internet, Subscription, Healthcare, Other) and
a **one-line plain-language reason** explaining what it is and why it is
paid. Saved bills show **Due soon / Overdue / Paid badges**, a **Due soon**
section lists what needs attention, **Mark paid** moves a bill out of the
due list, **duplicate warnings** catch a bill you are about to pay twice,
and a **monthly spending chart** shows totals per month with a breakdown
by tag. It reads **only** the images you upload here — never your inbox —
and only while the **AI reading** switch is ON. Turn the switch OFF and
nothing leaves the browser at all.

## Screenshots

| Extracted bill + live AI tag | Due soon badge & reminder |
|---|---|
| ![Extracted bill](screenshots/1-extracted-bill.png) | ![Due soon badge](screenshots/2-due-soon-badge.png) |

| Duplicate payment warning | Monthly spending chart |
|---|---|
| ![Duplicate warning](screenshots/3-duplicate-warning.png) | ![Monthly chart](screenshots/4-monthly-chart.png) |

## Run it

```bash
node server.js            # http://localhost:8080/
PORT=9000 node server.js  # custom port
```

No dependencies, no build step. Node 18+.

## Point it at your own gateway (live AI reading)

BillScope sends bill images to **your own gateway** (OpenAI-compatible chat
completions), never to a third-party AI API.

```bash
BILLSCOPE_GATEWAY_URL=https://api.sydear.space \
BILLSCOPE_GATEWAY_KEY=sk-your-key-here \
BILLSCOPE_MODEL=sydear-photon \
node server.js
```

| Variable | Default | What it is |
|---|---|---|
| `BILLSCOPE_GATEWAY_URL` | `https://api.sydear.space` | Your gateway base URL (no trailing path) |
| `BILLSCOPE_GATEWAY_KEY` | *(unset)* | Gateway API key. Unset = mock mode (see below) |
| `BILLSCOPE_MODEL` | `sydear-photon` | Vision model alias on your gateway |
| `PORT` | `8080` | Local port |

The key is read from the environment only. It is never written to a file,
never logged, and never sent to the browser — the browser talks to this
server, and only this server talks to the gateway.

## Mock mode (no key configured)

Without `BILLSCOPE_GATEWAY_KEY` the server runs in clearly-labelled mock
mode: the UI shows a "Demo mode" banner, every extraction is labelled
**"Mock reading (demo mode)"**, and:

- the 3 sample bills return fixed mock readings (matched by image SHA-256);
- any other image returns empty fields with an honest note telling you to
  set a key or fill the fields in yourself.

Mock mode never pretends to be live AI.

## Sample bills

`samples/` holds 3 clearly-fake bills (all marked SAMPLE — NOT A REAL BILL,
invented names and numbers), also loadable from the demo page:

| File | Amount | Due date |
|---|---|---|
| `bill-electric.png` — BrightVolt Energy, electricity | $86.40 | 2026-12-15 |
| `bill-internet.png` — MetroFiber, internet | $49.99 | 2026-12-20 |
| `bill-rent.png` — Harbor View Apartments, rent | $1,250.00 | 2026-12-05 |

Regenerate them with `python3 scripts/make-samples.py` (needs Pillow).

## What it does

- Upload by click, drag-and-drop, or paste; or load a sample bill.
- AI reading ON/OFF switch with plain-language status. OFF disables uploads
  and sends nothing (verified: zero `/api/extract` requests while OFF).
- Extracted amount / currency / due date / description shown next to the
  source image, all editable — check the AI's work before saving.
- **Tag + reason (Round 2):** each bill gets a tag chip and a one-line
  reason underneath. Correct either in the form before saving, or with the
  Edit button on any saved bill afterwards. Saved bills keep tag + reason
  in localStorage. Bills saved in Round 1 (no tag) are tagged locally on
  load using the same on-device rules — nothing is uploaded to tag them.
- **Due reminders + paid status (Round 3):** every bill shows a badge —
  **Due soon** (unpaid, due within 7 days, including today), **Overdue**
  (unpaid, past its due date), or **Paid**. A **Due soon** section above
  the list collects the unpaid bills that need attention, soonest first
  ("Overdue by 3 days", "Due in 4 days", "Due today"). **Mark paid**
  moves a bill out of the due list (and **Mark unpaid** brings it back);
  paid state survives reload.
- **Duplicate warnings (Round 3):** if a newly saved bill has the same
  amount and the same description as an older bill that is still unpaid —
  or was already paid in the same month as the new bill's due date — the
  newer copy shows: "Looks like a duplicate of the … bill — check before
  paying twice." The rule is deterministic (see below); only the newer
  copy is flagged.
- **Monthly spending chart (Round 3):** a plain-SVG bar chart of total
  spend per month (grouped by due date), with a per-tag breakdown for the
  selected month — click a bar to switch months. Totals count every saved
  bill, paid or not. Rendered from the saved bills in localStorage, so it
  updates as bills are added, paid, or edited.
- Saved bills list (browser localStorage only), survives reload.
- Responsive: verified at 1280px and 390px (mobile) with no overflow.

## Tags + reasons — how they are produced

The tag is one of: `Rent`, `Utilities`, `Internet`, `Subscription`,
`Healthcare`, `Other`.

| Situation | Where tag + reason come from | `tagSource` |
|---|---|---|
| Live gateway (key set) | The gateway AI, in the same vision call that reads the bill. The prompt asks for a tag from the allowed list and one plain-language reason sentence. | `ai` |
| Live, but the AI returns no usable tag/reason | Deterministic keyword rules on the description (server-side fallback). | `local` |
| Mock mode (no key) | The same keyword rules, applied to the mock reading. | `local` |
| AI switch OFF, saved bills | The frontend's identical copy of the rules, run on this device only. | `local` |
| You correct the tag or reason | Your edit wins. | `edited` |

Keyword rules (identical in `server.js` and `public/app.js` — keep them
in sync): rent/lease/apartment → Rent; electric/electricity/power/water/
gas/utility → Utilities; internet/fiber/broadband/wifi → Internet;
subscription/streaming/membership → Subscription; hospital/clinic/pharmacy/
medical → Healthcare; anything else → Other. Each tag has one fixed
plain-language reason sentence, e.g. Rent → "Monthly rent for your home —
the same payment every month."

The `/api/extract` response now returns:

```json
{
  "source": "mock",
  "extraction": {
    "amount": 86.40, "currency": "USD", "due_date": "2026-12-15",
    "description": "Electricity bill — BrightVolt Energy, Nov 2026 (412 kWh)",
    "tag": "Utilities",
    "reason": "A utility bill — power, water or gas for your home this month.",
    "tagSource": "local"
  },
  "note": "Mock reading of a known sample bill."
}
```

## Due reminders, duplicates, monthly chart — the Round 3 rules

All Round 3 features are computed on your device from the saved bills in
localStorage. No network calls are involved, and they work the same with
AI reading ON or OFF.

**Due dates.** Days-until-due is counted in whole calendar days from
today (local time) to the bill's due date: negative means overdue,
0 means due today, 1 means due tomorrow. A bill is **Due soon** when it
is unpaid and due within the next 7 days (0–7 days out); **Overdue**
when unpaid and past its due date; **Paid** once you mark it paid.
Paid bills never appear in the Due soon section.

**Duplicate rule.** Two bills are duplicates when they have the same
amount (exact) and the same description after normalising (lowercase,
trimmed, whitespace collapsed). Only the **newer** bill is flagged, and
only when the older matching bill is still unpaid, or was paid in the
same calendar month (YYYY-MM) as the newer bill's due date. So next
month's rent — same amount, same description, older copy paid last
month — is correctly *not* flagged, while a second copy of this month's
rent is. The warning reads: "Looks like a duplicate of the \<other
bill's description\> bill — check before paying twice."

**Monthly chart.** Bars are grouped by the month of each bill's due
date; the bar total is the sum of that month's bills (all saved bills,
paid or not). Click a bar to see that month's breakdown by tag, with
each tag's total, bill count, and share of the month. Amounts are summed
as entered — if a month ever mixes currencies, the chart says so and the
totals are still the plain sum of the entered amounts.

## Verify it yourself

The app itself has zero dependencies. To run the Playwright verification
suites locally, install Playwright once (`npm install -D playwright && npx playwright install chromium`), then:

```bash
node server.js                      # terminal 1
node verify/verify-round1.mjs       # terminal 2 — Playwright, 25 checks
node verify/verify-round2.mjs       # terminal 2 — Playwright, 34 checks
node verify/verify-round3.mjs       # terminal 2 — Playwright, 71 checks
```

## Reports & Submission

- [ROUND1-REPORT.md](ROUND1-REPORT.md) — Upload, extraction, mock mode, AI OFF switch (25/25 checks)
- [ROUND2-REPORT.md](ROUND2-REPORT.md) — Auto-tags, plain-language reasons, edit-in-place (34/34 checks)
- [ROUND3-REPORT.md](ROUND3-REPORT.md) — Due/Overdue badges, Mark paid, duplicate warnings, monthly chart (71/71 checks)
- [ROUND4-REPORT.md](ROUND4-REPORT.md) — Live deployment, demo video, screenshots, submission prep
- [SUBMISSION.md](SUBMISSION.md) — Devpost submission write-up
