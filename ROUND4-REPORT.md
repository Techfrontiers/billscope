# BillScope — Round 4 Report (PREP — NOT SUBMITTED)

Built 1 Dec 2026 (evening). SLAY HACKS 2026 submission deadline:
Mon 8 Dec 2026 05:00 Bangkok. **Nothing has been submitted to Devpost.**
SUBMISSION.md holds the paste-ready form text + Thai summary for the
user's approval; the form itself is filled later from the user's Devpost
account.

## What was built

### 1. GitHub repo — https://github.com/Techfrontiers/billscope
- Public repo under Techfrontiers, created via the custom GitHub helper
  (`gh_api.py` — the official MCP connector cannot create repos, 403).
- Remote HEAD `main`: `6402a49dee1b8cece44d46c501eee79f1f45c402`
  ("BillScope — SLAY HACKS 2026 entry (rounds 1-3)"), 16 files:
  `server.js`, `README.md`, `ROUND1/2/3-REPORT.md`, `VIDEO-SCRIPT.md`,
  `public/` (3), `samples/` (3 fake bills), `scripts/make-samples.py`,
  `verify/` (3 suites).
- README verified at repo root via the contents API (200).
- Secrets scan: zero hits — only env-var names in code/docs, no literal
  key values.
- Wrinkle: the first Git Data API push failed 409 "Git Repository is
  empty" (no blobs in a zero-commit repo); seeded with README.md via
  `put-file` first (commit `e75f894`), then the snapshot push succeeded.
  Remote history therefore has 2 commits.
- The local git repo has no remote configured (push went through the
  helper's Git Data API, not `git push` — no git credentials here).
- **Follow-up push (Round 4):** `billscope-demo.mp4` (3.5 MB),
  `screenshots/` (4 PNGs), updated `VIDEO-SCRIPT.md`, `SUBMISSION.md`,
  and this report — pushed as one snapshot commit on top (see below).

### 2. Public live demo — https://billscope.sydear.space/
- Deployed on a self-hosted VPS, Node v24.22.3, zero-dependency,
  managed via systemd (`active (running)`, `enabled`).
- DNS `billscope.sydear.space` configured as a proxied A record behind
  Cloudflare.
- Nginx reverse proxy to local port 8080 (`client_max_body_size 16m`),
  `nginx -t` passed, reloaded.
- Let's Encrypt cert via `certbot --nginx`, HTTP-01 worked first try
  behind the Cloudflare proxy. ECDSA, expires **2027-03-01**,
  auto-renewal scheduled.
- **Live mode (user's decision, changed mid-round from mock):** the
  gateway key lives in exactly one place — a root-only mode `0600`
  environment file on the server, referenced from the systemd unit via
  `EnvironmentFile=`. Written via stdin-fed SSH; never in any repo
  file, log, or chat output. Service journal confirms
  `(live gateway mode)`.
- **Leak sweep (by prefix count, key never printed):** 0 matches in the
  deployed app directory, nginx logs, service journal, unit file,
  vhost, served homepage, and workspace repo. Only the root-only env
  file contains it (count 1).

### 3. Demo video — `billscope-demo.mp4` (2:10, 1280×720)
- First cut was recorded against the local mock demo; **re-recorded
  against the live public URL** once the live demo was up.
- Final: **130.56 s (2:10)**, H.264 1280×720 25 fps + AAC narration,
  3,492,824 bytes. English TTS narration throughout.
- Walkthrough: electric sample → fields + Utilities tag + reason →
  save → rent with Due soon badge → internet → monthly chart
  (Dec USD 1,386.39) → Mark rent paid → re-save electric → duplicate
  warning. Frames checked: no Demo banner anywhere, live-AI labels
  ("Read by sydear-photon through your own gateway", "Tag suggested
  by live AI"), live reasons vary per call (real gateway, not fixed
  mock text). Audio present throughout (silencedetect: zero gaps,
  mean −22.2 dB).
- Caveats: raw live footage ran 140.5 s vs 128.8 s narration, so the
  `-shortest` assembly cuts the final landing-page shot — the closing
  line plays over the bills list instead.

### 4. Screenshots — `screenshots/` (1280×720, live, no banner)
1. `1-extracted-bill.png` — electric extraction, live label, Utilities + reason
2. `2-due-soon-badge.png` — Due soon section, rent "Due soon", "Due in 4 days"
3. `3-duplicate-warning.png` — duplicate warning, rent Paid
4. `4-monthly-chart.png` — Dec 2026 bar USD 1,386.39 + tag breakdown
   (Rent 1,250.00 / Utilities 86.40 / Internet 49.99)

### 5. Submission content — `SUBMISSION.md`
Paste-ready English for every Devpost field (name, tagline, problem,
solution, AI implementation, responsible-AI/privacy, challenges, what's
next, built-with) + links + a faithful Thai summary for the user's
approval + a pre-submit checklist. Video link is a TODO: the MP4 must
be uploaded to YouTube as Unlisted first (Devpost needs a hosted video
URL; the MP4 in the repo is the source file, not a playable link).

## What was actually verified live (with evidence)

- **Public demo:** `GET /` → 200; `/api/status` →
  `{"mockMode":false,"gatewayUrl":"https://api.sydear.space",
  "model":"sydear-photon","gatewayConfigured":true}` — the Demo-mode
  banner is hidden by JS (`mockBanner.hidden = !mockMode`). Live
  extractions through the public link, all `source: "gateway"`,
  `tagSource: "ai"`: electric **$86.40 / 2026-12-15 / Utilities**,
  internet **$49.99 / 2026-12-20 / Internet**, rent **$1,250.00 /
  2026-12-05 / Rent**.
- **Video (independent re-check):** ffprobe — duration 130.56 s, h264
  1280×720 + AAC, 3,492,824 bytes. Frames at 5/30/55/80/105/125 s show
  the real live UI, no banner, no "Mock reading".
- **App regression:** Round 3 suite re-run after all Round 4 work:
  **71 passed, 0 failed** (local server; stopped afterwards).
- **Repo:** README + all files confirmed at root via the contents API.

## What is still UNVERIFIED / open

- **No rendered-browser screenshot of the public demo:** the deploy
  run had no live-browser tool and no Chromium binary on the VM, so
  "banner gone" is established via `/api/status` + the app's JS logic,
  not a rendered screenshot. The video frames (recorded in a real
  Chromium against the public URL) do show the live page with no
  banner — that is the closest visual proof so far. One live-browser
  look by the parent agent would close this.
- **Video link:** `billscope-demo.mp4` is in the repo but not hosted as
  a playable link. YouTube (Unlisted) upload is still owed before the
  Devpost form can be completed.
- **Devpost submission itself:** not started. Needs the video link,
  the 4 screenshots, the SUBMISSION.md text, and the user's approval
  of the Thai summary — then the form is filled from the user's Devpost
  account (Techfrontiers) before Mon 8 Dec 05:00 Bangkok.
- Live AI tagging (Round 2) is now verified end-to-end through the
  public demo (tag + reason from the gateway in the same call) — the
  Round 2 gap is closed.

## Three-point check

1. No hard-coded keys/secrets in the repo, the video, or any doc —
   the gateway key exists only in a root-only mode `0600` environment
   file on the server. Grep clean everywhere else.
2. Every number in this report and SUBMISSION.md is an observed result
   above (durations, amounts, dates, check counts).
3. Verification re-run independently: public demo re-checked by curl
   (`/` 200, `/api/status` live), MP4 re-probed, Round 3 suite re-run
   (71/71).
