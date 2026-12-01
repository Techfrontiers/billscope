// BillScope Round 2 — entry-point verification (Playwright).
// Starts where the user starts (http://localhost:8080/), follows the same
// clicks a user follows, and asserts what is visible on the page.
// Covers: auto-tag + reason per bill, correcting tag/reason before saving,
// editing tag/reason after saving, persistence, legacy Round 1 migration,
// and AI-OFF behaviour (tags stay visible, nothing is sent).
// Run: node verify/verify-round2.mjs   (server must already be running)
import path from "path";
import { fileURLToPath } from "url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLES = path.resolve(__dirname, "..", "samples");
const BASE = process.env.BILLSCOPE_URL || "http://localhost:8080/";
const LAUNCH_OPTS = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};

let pass = 0, fail = 0;
function check(name, ok, extra = "") {
  if (ok) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}

const browser = await chromium.launch(LAUNCH_OPTS);

// ---------- Context A: legacy Round 1 bill migrates locally ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => {
    localStorage.setItem("billscope.bills.v1", JSON.stringify([{
      amount: 86.40, currency: "USD", due_date: "2026-12-15",
      description: "Electricity bill — BrightVolt Energy, Nov 2026",
      addedAt: new Date().toISOString(),
    }]));
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 1, null, { timeout: 5000 });
  const item = await page.textContent("#billList li");
  check("legacy bill migrated: tag chip Utilities", item.includes("Utilities"));
  check("legacy bill migrated: reason line present",
    item.includes("A utility bill — power, water or gas for your home this month."));
  check("legacy migration: no page/console errors", errors.length === 0, errors.join(" | "));
  await ctx.close();
}

// ---------- Context B: main Round 2 flow ----------
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
let extractCalls = 0;
page.on("request", (r) => { if (r.url().includes("/api/extract")) extractCalls++; });

await page.goto(BASE, { waitUntil: "networkidle" });
check("entry page loads, title visible",
  (await page.textContent("h1")) === "BillScope");
check("AI switch is ON by default", await page.isChecked("#aiSwitch"));
check("mock banner visible (no gateway key)",
  await page.isVisible("#mockBanner"));

// --- Electric sample: tag + reason suggested, corrected before saving ---
await page.click('[data-sample="bill-electric.png"]');
await page.waitForFunction(() => document.querySelector("#fAmount").value !== "", null, { timeout: 8000 });
check("electric: tag suggested = Utilities", (await page.inputValue("#fTag")) === "Utilities");
check("electric: reason suggested = utility template",
  (await page.inputValue("#fReason")) === "A utility bill — power, water or gas for your home this month.");
check("electric: tag hint says on-device rules",
  (await page.textContent("#tagHint")).includes("on-device rules"));
// User corrects both before saving.
await page.selectOption("#fTag", "Subscription");
await page.fill("#fReason", "Monthly streaming test — corrected by hand.");
await page.click("#saveBtn");
await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 1, null, { timeout: 5000 });
const bill1 = await page.textContent("#billList li");
check("saved bill 1: corrected chip Subscription shown", bill1.includes("Subscription"));
check("saved bill 1: corrected reason shown", bill1.includes("Monthly streaming test — corrected by hand."));
check("saved bill 1: amount 86.40 still there", bill1.includes("86.40"));

// --- Internet sample: suggested tag kept as-is ---
await page.click('[data-sample="bill-internet.png"]');
await page.waitForFunction(() => document.querySelector("#fAmount").value === "49.99", null, { timeout: 8000 });
check("internet: tag suggested = Internet", (await page.inputValue("#fTag")) === "Internet");
check("internet: reason suggested = internet template",
  (await page.inputValue("#fReason")) === "Your monthly internet bill — keeps your home connected.");
await page.click("#saveBtn");
await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 2, null, { timeout: 5000 });

// --- Rent sample via file upload ---
const fileInput = page.locator("#fileInput");
await fileInput.setInputFiles(path.join(SAMPLES, "bill-rent.png"));
await page.waitForFunction(() => document.querySelector("#fAmount").value === "1250", null, { timeout: 8000 });
check("rent via upload: tag suggested = Rent", (await page.inputValue("#fTag")) === "Rent");
check("rent via upload: reason suggested = rent template",
  (await page.inputValue("#fReason")) === "Monthly rent for your home — the same payment every month.");
await page.click("#saveBtn");
await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 3, null, { timeout: 5000 });
check("three bills saved", true);

// --- Persistence across reload (tags + reasons survive) ---
await page.reload({ waitUntil: "networkidle" });
await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 3, null, { timeout: 5000 });
const allText = await page.textContent("#billList");
check("after reload: Subscription chip persists", allText.includes("Subscription"));
check("after reload: Internet chip persists", allText.includes("Internet"));
check("after reload: Rent chip persists", allText.includes("Rent"));
check("after reload: corrected reason persists", allText.includes("Monthly streaming test — corrected by hand."));

// --- Edit after saving: change the newest bill's tag (rent -> Other) ---
await page.locator("#billList li .edit-btn").nth(0).click();
await page.waitForFunction(() => document.querySelector("#saveBtn").textContent === "Save changes", null, { timeout: 5000 });
check("edit mode: form prefilled with saved tag Rent", (await page.inputValue("#fTag")) === "Rent");
check("edit mode: save button reads Save changes", true);
await page.selectOption("#fTag", "Other");
await page.fill("#fReason", "Checked — this one is a one-off deposit.");
await page.click("#saveBtn");
await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 3, null, { timeout: 5000 });
const afterEdit = await page.textContent("#billList li");
check("after edit: first bill chip is now Other", afterEdit.includes("Other"));
check("after edit: new reason shown", afterEdit.includes("Checked — this one is a one-off deposit."));
check("after edit: still 3 bills (updated in place, not duplicated)",
  (await page.locator("#billList li").count()) === 3);

// --- AI OFF: nothing is sent, saved tags stay visible ---
const callsBeforeOff = extractCalls;
await page.click(".switch");
await page.waitForFunction(() => !document.querySelector("#aiSwitch").checked, null, { timeout: 5000 });
check("AI OFF status text shown",
  (await page.textContent("#aiStatus")).includes("AI reading is OFF"));
await page.click('[data-sample="bill-internet.png"]');
await page.waitForTimeout(800);
check("OFF: error shown, no extraction started", await page.isVisible("#uploadError"));
check("OFF: no /api/extract request fired", extractCalls === callsBeforeOff);
const offList = await page.textContent("#billList");
check("OFF: saved bills still show tags locally",
  offList.includes("Subscription") && offList.includes("Internet") && offList.includes("Other"));

// --- Mobile viewport (seed one tagged bill first, fresh profile) ---
const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await mobCtx.addInitScript(() => {
  localStorage.setItem("billscope.bills.v1", JSON.stringify([{
    id: "b-mobile-seed", amount: 49.99, currency: "USD", due_date: "2026-12-20",
    description: "Internet bill — MetroFiber Fiber 500 Mbps, Dec 2026",
    tag: "Internet", reason: "Your monthly internet bill — keeps your home connected.",
    tagSource: "local", addedAt: new Date().toISOString(),
  }]));
});
const mob = await mobCtx.newPage();
await mob.goto(BASE, { waitUntil: "networkidle" });
await mob.waitForFunction(() => document.querySelectorAll("#billList li").length === 1, null, { timeout: 5000 });
const overflow = await mob.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check("mobile 390px: no horizontal overflow", !overflow);
check("mobile: tag chip visible", await mob.isVisible(".chip"));
check("mobile: reason line visible", await mob.isVisible(".bill-reason"));

check("no page errors or console errors", errors.length === 0, errors.join(" | "));

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
