# BillScope — Round 2 Report

Built 1 Dec 2026 (late evening; 2 Dec UTC). SLAY HACKS 2026 submission deadline:
Mon 8 Dec 2026 05:00 Bangkok (verified live on slayy-hacks.devpost.com,
1 Dec 2026).

## What was built

Auto-tags + plain-language reasons, on top of the Round 1 demo in
`billscope/`:

- `server.js` — `/api/extract` now also returns `tag`, `reason` and
  `tagSource` with every extraction. Live, the gateway prompt asks the
  vision model for a tag (exactly one of Rent / Utilities / Internet /
  Subscription / Healthcare / Other) and one plain-language reason
  sentence, in the same call that reads the amount and due date.
  `finalizeTagging()` validates the AI's answer and falls back to
  deterministic keyword rules on the description whenever the AI returns
  no usable tag or reason. Mock mode applies the same rules to the mock
  reading. No key is ever read from anywhere except the
  `BILLSCOPE_GATEWAY_KEY` environment variable.
- `public/app.js` / `index.html` / `styles.css` — the result form has a
  Tag dropdown and a Reason field, prefilled from the extraction with a
  hint saying who suggested them ("live AI" or "on-device rules").
  Each saved bill shows a coloured tag chip + the reason line underneath.
  An Edit button on every saved bill loads it back into the form
  ("Save changes" updates it in place, never duplicates it). Bills saved
  in Round 1 (no tag/reason) are tagged locally on load by an identical
  copy of the keyword rules — purely on-device, no network involved.
- `verify/verify-round2.mjs` — Playwright entry-point test, 34 checks.

## What was actually verified live (with evidence)

Verification ran from the real entry point: `http://localhost:8080/` in
headless Chromium, following the same clicks a user follows
(`verify/verify-round2.mjs`).

- **34/34 checks passed, twice** (second run: 34 passed, 0 failed).
- Electric sample: tag suggested **Utilities**, reason suggested exactly
  "A utility bill — power, water or gas for your home this month.",
  hint says "on-device rules" (mock mode). User corrected tag to
  **Subscription** and reason to "Monthly streaming test — corrected by
  hand." before saving; the list showed the corrected chip + reason.
- Internet sample: tag **Internet**, reason "Your monthly internet bill
  — keeps your home connected."; saved as-is as the 2nd bill.
- Rent sample via file upload: tag **Rent**, reason "Monthly rent for
  your home — the same payment every month."; saved as the 3rd bill.
- After reload: all 3 bills persisted with chips (Subscription,
  Internet, Rent) and the corrected reason.
- Edit after saving: Edit on the rent bill prefilled tag Rent, button
  read "Save changes"; changed tag to **Other** + new reason; saved —
  list showed Other + new reason, still 3 bills (updated in place).
- AI OFF: status text shown, sample click errored, **zero
  `/api/extract` requests fired**, and all saved bills still showed
  their tags (computed locally, nothing uploaded).
- Legacy migration: a Round 1-style bill (no id/tag/reason) seeded into
  localStorage was tagged **Utilities** with the utility reason on load.
- Mobile 390px: no horizontal overflow; tag chip and reason line visible.
- No page errors, no console errors.
- API-level check (direct curl, mock mode): all 3 samples returned the
  correct tag + reason + `tagSource: "local"`.
- Round 1 regression: `verify-round1.mjs` still **25/25 passed**.
- Three-point check: (1) grep found **no hard-coded keys/secrets** —
  only the env-var name in code/docs; (2) every number in this report
  and the README is an observed result above; (3) the Round 2 suite was
  re-run a second time from scratch (34/34 again) and the Round 1 suite
  re-run as a regression check (25/25).
- One test bug found and fixed during verification: the first mobile
  check looked for a tag chip on a fresh empty profile (no saved bills),
  so it failed for the wrong reason. The check now seeds one tagged bill
  first; it is not an app bug.

## What is still UNVERIFIED (honest gaps)

- **Live AI tagging.** The Round 1 live test (1 Dec evening, per the
  parent agent's note) proved `sydear-photon` via the gateway reads
  amounts and due dates correctly. But the Round 2 prompt change — asking
  for `tag` + `reason` in the same call — has **never run live**. The
  validation + keyword fallback (`finalizeTagging`) is written to catch
  a bad AI answer, but live tag quality, reason quality, and whether the
  model honours the exact tag list are unproven. No gateway key exists in
  this environment (the key used for the Round 1 live test was supplied
  transiently and was NOT stored), so this build was verified in mock
  mode only. Live-test steps for the key holder are below.
- Not yet deployed anywhere public; not yet on GitHub (deliberately —
  Round 2 build only). No demo video yet (Round 4).

## Live test — for the key holder

```bash
cd billscope
BILLSCOPE_GATEWAY_KEY=sk-... node server.js   # do NOT paste the key in chat; set it as an env var
# open http://localhost:8080/ — the "Demo mode" banner must be GONE
# 1. Click the electric sample bill.
#    Expect: amount 86.40 / USD / 2026-12-15, tag Utilities,
#    reason a sensible one-line sentence, tag hint "Tag suggested by live AI",
#    source note "Read by live AI through your own gateway".
# 2. Click the rent sample bill.
#    Expect: tag Rent, reason about monthly rent.
# 3. Upload a NEW bill image (not one of the 3 samples).
#    Expect: a tag from the allowed list + a reason that actually matches
#    the bill — not a generic sentence. If the tag is wrong, the fallback
#    should still produce a sensible tag from the description; check the
#    tag hint to see which path was used ("live AI" vs "on-device rules").
# 4. Turn AI OFF, reload, confirm saved bills still show their tags.
```

## What Round 3 needs

Due-date / duplicate reminders + monthly graphs, on top of the tagged
bill list. Then Round 4 (2–4 min video + Devpost form).
