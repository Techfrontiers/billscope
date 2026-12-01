// BillScope Round 1 — entry-point verification (Playwright).
// Starts where the user starts (http://localhost:8080/), follows the same
// clicks a user follows, and asserts what is visible on the page.
// Run: node verify/verify-round1.mjs   (server must already be running)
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
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });

// Track extract requests to prove OFF mode sends nothing.
let extractCalls = 0;
page.on("request", (r) => { if (r.url().includes("/api/extract")) extractCalls++; });

await page.goto(BASE, { waitUntil: "networkidle" });
check("entry page loads, title visible",
  (await page.textContent("h1")) === "BillScope");
check("AI switch is ON by default", await page.isChecked("#aiSwitch"));
check("mock banner visible (no gateway key)",
  await page.isVisible("#mockBanner"));

// --- Happy path: sample electric bill, correct, save ---
await page.click('[data-sample="bill-electric.png"]');
await page.waitForFunction(() => document.querySelector("#fAmount").value !== "", null, { timeout: 8000 });
check("electric: amount filled = 86.40", (await page.inputValue("#fAmount")) === "86.4");
check("electric: currency filled = USD", (await page.inputValue("#fCurrency")) === "USD");
check("electric: due date filled = 2026-12-15", (await page.inputValue("#fDue")) === "2026-12-15");
check("electric: description mentions BrightVolt",
  (await page.inputValue("#fDesc")).includes("BrightVolt"));
check("source note says Mock reading",
  (await page.textContent("#sourceNote")).includes("Mock reading"));
check("preview image shown", await page.isVisible("#previewImg"));

// User corrects the amount before saving (hallucination guard).
await page.fill("#fAmount", "86.41");
await page.click('button[type="submit"]');
await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 1, null, { timeout: 5000 });
const firstBill = await page.textContent("#billList li");
check("saved bill appears in list with corrected amount 86.41", firstBill.includes("86.41"));
check("saved bill shows due date", firstBill.includes("2026-12-15"));
check("saved bill shows description", firstBill.includes("BrightVolt"));

// --- AI OFF path: nothing may be sent ---
const callsBeforeOff = extractCalls;
// The checkbox itself is visually hidden (standard toggle pattern);
// a real user clicks the visible slider, i.e. the <label class="switch">.
await page.click(".switch");
await page.waitForFunction(() => !document.querySelector("#aiSwitch").checked, null, { timeout: 5000 });
check("AI OFF status text shown",
  (await page.textContent("#aiStatus")).includes("AI reading is OFF"));
check("dropzone disabled when OFF",
  (await page.getAttribute("#dropzone", "class")).includes("disabled"));
await page.click('[data-sample="bill-internet.png"]');
await page.waitForTimeout(800);
check("OFF: error shown, no extraction started",
  await page.isVisible("#uploadError"));
check("OFF: no /api/extract request fired", extractCalls === callsBeforeOff);
check("OFF: result card stays hidden", await page.isHidden("#resultCard"));

// --- Back ON: file-upload path with the internet bill ---
await page.click(".switch");
await page.waitForFunction(() => document.querySelector("#aiSwitch").checked, null, { timeout: 5000 });
const fileInput = page.locator("#fileInput");
await fileInput.setInputFiles(path.join(SAMPLES, "bill-internet.png"));
// Wait for THIS upload's result, not stale values left in the form.
await page.waitForFunction(() => document.querySelector("#fAmount").value === "49.99", null, { timeout: 8000 });
check("internet via upload: amount = 49.99", (await page.inputValue("#fAmount")) === "49.99");
check("internet via upload: due = 2026-12-20", (await page.inputValue("#fDue")) === "2026-12-20");
await page.click('button[type="submit"]');
await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 2, null, { timeout: 5000 });
check("second bill saved, list has 2", true);

// --- Persistence across reload ---
await page.reload({ waitUntil: "networkidle" });
await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 2, null, { timeout: 5000 });
check("bills persist after reload (localStorage)", true);

// --- Mobile viewport ---
const mob = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mob.goto(BASE, { waitUntil: "networkidle" });
const overflow = await mob.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check("mobile 390px: no horizontal overflow", !overflow);
check("mobile: AI switch visible", await mob.isVisible(".switch")); // the label/slider; the checkbox input itself is opacity:0 by design
check("mobile: dropzone visible", await mob.isVisible("#dropzone"));

check("no page errors or console errors", errors.length === 0, errors.join(" | "));

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
