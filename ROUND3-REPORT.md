# BillScope — Round 3 Report

Built 1 Dec 2026 (afternoon). SLAY HACKS 2026 submission deadline:
Mon 8 Dec 2026 05:00 Bangkok (verified live on slayy-hacks.devpost.com,
1 Dec 2026).

## What was built

Due-date / duplicate reminders + monthly graphs, on top of the Round 1–2
demo in `billscope/` — all computed on-device from the saved bills in
localStorage, no new network calls:

- `public/app.js` — **Due soon / Overdue / Paid badges** on every bill
  (due within 7 days incl. today = Due soon; past due = Overdue);
  a **Due soon section** above the list collecting unpaid bills that
  need attention, soonest first ("Overdue by 3 days", "Due in 4 days",
  "Due today"); **Mark paid / Mark unpaid** buttons (paid state +
  `paidAt` persisted; paid bills leave the due list); a deterministic
  **duplicate warning** on the newer copy only ("Looks like a duplicate
  of the … bill — check before paying twice."); and a **monthly spending
  chart** — plain SVG bars per month (grouped by due date) with a
  per-tag breakdown for the clicked month. Old bills without a paid flag
  migrate to `paid: false` on load. Editing a bill keeps its paid state.
- `public/index.html` — Due soon section inside the bills card, new
  Monthly spending card (chart + tag breakdown + empty state), footer
  updated to Round 3.
- `public/styles.css` — badge styles (amber Due soon, red Overdue,
  green Paid), duplicate-warning box, Due soon section, chart bars
  (selected bar highlighted), tag-breakdown bars.
- `verify/verify-round3.mjs` — Playwright entry-point test, 71 checks.

## What was actually verified live (with evidence)

Verification ran from the real entry point: `http://localhost:8080/` in
headless Chromium, following the same clicks a user follows
(`verify/verify-round3.mjs`, run twice, independently). "Today" was
frozen to 2026-12-01 (the VM date) with a test-only Date override in the
test script — the app itself always uses the real clock — and one
context ran on the real clock as a control.

- **71/71 checks passed, twice** (second run: 71 passed, 0 failed).
- Due soon (seeded bills, today 1 Dec): rent due 2026-12-05 listed
  "Due in 4 days", water due 2026-11-28 listed "Overdue by 3 days",
  overdue first; paid gym, electric (14 days out) and internet (19 days
  out) correctly excluded; count 2.
- Badges: rent "Due soon", water "Overdue", paid gym "Paid", electric
  no badge. The Due soon badge's amber background was checked by
  computed style — this caught a real bug (see below).
- Monthly chart (seeded bills): Nov 2026 bar **USD 32.10**, Dec 2026 bar
  **USD 1,411.39** (25.00 + 49.99 + 86.40 + 1,250.00). Breakdown
  defaults to the latest month (Dec): Rent USD 1,250.00, Utilities
  USD 86.40, Internet USD 49.99, Subscription USD 25.00. Clicking the
  Nov bar switched the breakdown to Nov (Utilities USD 32.10).
- Mark paid: rent left the due list (count 2 → 1), showed the Paid
  badge, button flipped to "Mark unpaid", and the Dec chart total stayed
  USD 1,497.79 (paid bills still count toward the month). Mark unpaid
  brought it back (count 3 with the duplicate rent also present).
- Duplicates: re-saving the electric sample flagged only the new copy
  ("Looks like a duplicate of the Electricity bill — BrightVolt Energy,
  Nov 2026 (412 kWh) bill — check before paying twice."), exactly 1
  warning; re-saving rent while the older rent was paid this month
  flagged the new rent too (2 warnings), Dec total rose to
  **USD 2,747.79**, breakdown Rent USD 2,500.00 / Utilities USD 172.80.
- Not-a-duplicate cases (6 seeded bills, frozen today): same
  description + amount but older copy paid in November while the new
  bill is due in December → **no warning**; same amount with a
  different description → no warning; similar description with a
  different amount → no warning. Zero warnings in the whole list.
- Full UI flow (fresh profile, frozen today): the 3 sample bills saved
  by clicking; due-soon showed rent only; chart Dec total
  **USD 1,386.39**; Mark paid hid the due-soon section and survived a
  reload; re-saving electric flagged the duplicate; chart
  USD 1,472.79 after the duplicate.
- Real-clock control (no date freeze): due-soon showed rent with the
  label computed from the real clock ("Due in 4 days" on 1 Dec), chart
  Dec total USD 1,386.39, breakdown rendered.
- Mobile 390px: no horizontal overflow; due-soon section, Due soon
  badge, chart SVG, tag breakdown, and Mark paid button all visible.
- No page errors, no console errors in any context.
- Regressions: Round 1 suite still **25/25 passed**, Round 2 suite
  still **34/34 passed**.
- Three-point check: (1) grep found **no hard-coded keys/secrets** —
  only the env-var name in code/docs; (2) every number in this report
  and the README is an observed result above; (3) the Round 3 suite was
  re-run a second time from scratch (71/71 again) and the Round 1 + 2
  suites re-run as regression checks (25/25, 34/34).

## Bugs found and fixed during verification

1. **Due soon badge had no amber styling (real app bug).** The app
   emits the class `badge-due-soon` (from status `"due-soon"`), but the
   CSS defined `.badge-due` — so the badge rendered with plain badge
   styling and no amber background. Text-based checks passed, which is
   why the computed-style check exists: it caught the mismatch. Fixed
   by renaming the CSS rule to `.badge-due-soon`. The test now asserts
   the computed background colour.
2. **Test bug: reload re-applied the seed.** The seeded context used
   `addInitScript` for the localStorage seed, which runs on every
   navigation — so the reload in the persistence check reset the list
   to the 5 seeded bills instead of keeping the 7 saved during the
   test. Fixed by seeding via `page.evaluate` + reload; the date
   freeze stays in `addInitScript` (it does not touch storage).
3. **Test bug: wrong Chromium path.** The suite pointed at
   `chromium-1248/chrome` instead of `chromium-1248/chrome-linux64/chrome`.
   Fixed; the path now matches the Round 1/2 suites.
4. **Test bug: `bd` was block-scoped to Context A** and reused in
   Context B without a declaration. Fixed with a top-level `let bd`.

## What is still UNVERIFIED (honest gaps)

- **Live AI tagging (from Round 2) is still unverified.** Round 1's
  live test proved `sydear-photon` via the gateway reads amounts and
  due dates correctly, but the Round 2 prompt change (tag + reason in
  the same call) has never run live. No gateway key exists in this
  environment (the key used for the Round 1 live test was supplied
  transiently and was NOT stored). Round 3 features do not need the
  gateway at all — they are computed locally — so this gap does not
  affect Round 3. Live-test steps for the key holder are in
  ROUND2-REPORT.md.
- The date freeze used in verification is a test-only override; the
  app's date math was also confirmed on the real clock (Context C).
- Not yet deployed anywhere public; not yet on GitHub (deliberately —
  Round 3 build only). No demo video yet (Round 4).

## What Round 4 needs

2–4 minute demo video + Devpost submission form. The demo script
should show: upload a bill → AI reads it → tag + reason → due-soon
badge → mark paid → duplicate warning → monthly chart.
