// BillScope Round 3 — entry-point verification (Playwright).
// Starts where the user starts (http://localhost:8080/), follows the same
// clicks a user follows, and asserts what is visible on the page.
// Covers: Due soon / Overdue badges + Due soon section, Mark paid /
// Mark unpaid, duplicate warnings (unpaid + paid-this-month + the
// not-a-duplicate cases), monthly chart totals + per-tag breakdown, and
// persistence. "Today" is frozen to 2026-12-01 (the VM date) via a
// test-only Date override in addInitScript — the app itself always uses
// the real clock; one context runs on the real clock as a control.
// Run: node verify/verify-round3.mjs   (server must already be running)
import path from "path";
import { fileURLToPath } from "url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BILLSCOPE_URL || "http://localhost:8080/";
const LAUNCH_OPTS = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const SAMPLES = path.resolve(__dirname, "..", "samples") + path.sep;

let pass = 0, fail = 0;
let bd; // shared scratch for breakdown text across contexts
function check(name, ok, extra = "") {
  if (ok) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (extra ? " — " + extra : "")); }
}

// Test-only: freeze "today" to 2026-12-01T12:00. Multi-arg construction
// (new Date(y, m, d)) is preserved — the app parses due dates that way.
const FREEZE_DATE = `
  (function () {
    var RealDate = Date;
    var FIXED = new RealDate("2026-12-01T12:00:00").getTime();
    function FakeDate() {
      var a = Array.prototype.slice.call(arguments);
      if (a.length === 0) return new RealDate(FIXED);
      if (a.length === 1) return new RealDate(a[0]);
      return new RealDate(a[0], a[1], a[2] || 0, a[3] || 0, a[4] || 0, a[5] || 0, a[6] || 0);
    }
    FakeDate.prototype = RealDate.prototype;
    FakeDate.now = function () { return FIXED; };
    FakeDate.parse = RealDate.parse;
    FakeDate.UTC = RealDate.UTC;
    window.Date = FakeDate;
  })();
`;

function seedBills(bills) {
  return `localStorage.setItem("billscope.bills.v1", JSON.stringify(${JSON.stringify(bills)}));`;
}

const REASON = {
  Rent: "Monthly rent for your home — the same payment every month.",
  Utilities: "A utility bill — power, water or gas for your home this month.",
  Internet: "Your monthly internet bill — keeps your home connected.",
  Subscription: "A recurring subscription — charged again every billing cycle.",
};
function bill(id, amount, due, desc, tag, paid, paidAt, addedAt) {
  return { id, amount, currency: "USD", due_date: due, description: desc,
    tag, reason: REASON[tag], tagSource: "local",
    paid: !!paid, paidAt: paidAt || null, addedAt };
}

// Context A seed (newest first): gym paid, water overdue, internet,
// electric, rent. Today = 2026-12-01.
const SEED_A = [
  bill("b-gym", 25.00, "2026-12-03", "Gym membership — FitLife Gym, Dec 2026", "Subscription", true, "2026-12-01T08:00:00.000Z", "2026-12-01T08:00:00.000Z"),
  bill("b-water", 32.10, "2026-11-28", "Water bill — City Water, Nov 2026", "Utilities", false, null, "2026-11-30T10:00:00.000Z"),
  bill("b-net", 49.99, "2026-12-20", "Internet bill — MetroFiber Fiber 500 Mbps, Dec 2026", "Internet", false, null, "2026-11-29T10:00:00.000Z"),
  bill("b-elec", 86.40, "2026-12-15", "Electricity bill — BrightVolt Energy, Nov 2026 (412 kWh)", "Utilities", false, null, "2026-11-28T10:00:00.000Z"),
  bill("b-rent", 1250.00, "2026-12-05", "Rent — Harbor View Apartments, Apt 4B, Dec 2026", "Rent", false, null, "2026-11-27T10:00:00.000Z"),
];
// Context D seed (newest first): none of these may be flagged as duplicates.
const SEED_D = [
  bill("d-phone-new", 40.00, "2026-12-15", "Phone bill — CellCo", "Subscription", false, null, "2026-11-30T10:00:00.000Z"),
  bill("d-water-dec", 32.10, "2026-12-10", "Water bill — City Water, Dec 2026", "Utilities", false, null, "2026-11-29T10:00:00.000Z"),
  bill("d-elec-dec", 90.00, "2026-12-18", "Electricity bill — BrightVolt Energy, Dec 2026", "Utilities", false, null, "2026-11-28T10:00:00.000Z"),
  bill("d-elec-nov", 86.40, "2026-12-15", "Electricity bill — BrightVolt Energy, Nov 2026 (412 kWh)", "Utilities", false, null, "2026-11-27T10:00:00.000Z"),
  bill("d-water-nov", 32.10, "2026-11-28", "Water bill — City Water, Nov 2026", "Utilities", true, "2026-11-25T09:00:00.000Z", "2026-11-25T09:00:00.000Z"),
  bill("d-phone-old", 40.00, "2026-11-15", "Phone bill — CellCo", "Subscription", true, "2026-11-20T09:00:00.000Z", "2026-11-20T09:00:00.000Z"),
];
// Context C/E seed: the 3 sample bills, as the app would save them.
const SEED_SAMPLES = [
  bill("s-rent", 1250.00, "2026-12-05", "Rent — Harbor View Apartments, Apt 4B, Dec 2026", "Rent", false, null, new Date().toISOString()),
  bill("s-net", 49.99, "2026-12-20", "Internet bill — MetroFiber Fiber 500 Mbps, Dec 2026", "Internet", false, null, new Date().toISOString()),
  bill("s-elec", 86.40, "2026-12-15", "Electricity bill — BrightVolt Energy, Nov 2026 (412 kWh)", "Utilities", false, null, new Date().toISOString()),
];

const browser = await chromium.launch(LAUNCH_OPTS);

function newErrors() {
  const errors = [];
  return {
    errors,
    attach(page) {
      page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
      page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
    },
  };
}
async function billCount(page) {
  return page.locator("#billList li").count();
}
async function dueSoonText(page) {
  return (await page.textContent("#dueSoonSection")) || "";
}
async function liWith(page, text) {
  return page.locator("#billList li", { hasText: text });
}

// ================= Context A: seeded bills, frozen today = 2026-12-01 =================
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(FREEZE_DATE);
  const page = await ctx.newPage();
  const errs = newErrors(); errs.attach(page);
  await page.goto(BASE, { waitUntil: "networkidle" });
  // Seed via evaluate (not addInitScript): a reload later in this context
  // must keep the bills saved during the test, not re-apply the seed.
  await page.evaluate((seed) => {
    localStorage.setItem("billscope.bills.v1", JSON.stringify(seed));
  }, SEED_A);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 5, null, { timeout: 5000 });

  // --- Due soon section: rent (4 days) + water (overdue 3 days) only ---
  check("A: due-soon section visible", await page.isVisible("#dueSoonSection"));
  const dueText = await dueSoonText(page);
  check("A: due-soon lists rent 'Due in 4 days'", dueText.includes("Harbor View") && dueText.includes("Due in 4 days"));
  check("A: due-soon lists water 'Overdue by 3 days'", dueText.includes("City Water") && dueText.includes("Overdue by 3 days"));
  check("A: due-soon count is 2", (await page.textContent("#dueSoonCount")).includes("2"));
  check("A: due-soon excludes paid gym", !dueText.includes("FitLife"));
  check("A: due-soon excludes electric (14 days out)", !dueText.includes("BrightVolt"));
  check("A: due-soon excludes internet (19 days out)", !dueText.includes("MetroFiber"));
  check("A: overdue listed before due-soon (soonest first)",
    dueText.indexOf("City Water") < dueText.indexOf("Harbor View"));

  // --- Badges on the list items ---
  const rentLi = await liWith(page, "Harbor View");
  check("A: rent item has Due soon badge", (await rentLi.textContent()).includes("Due soon"));
  check("A: Due soon badge has the amber background (class matches CSS)",
    await page.evaluate(() => {
      const el = document.querySelector(".badge-due-soon");
      return !!el && getComputedStyle(el).backgroundColor === "rgb(253, 240, 213)";
    }));
  const waterLi = await liWith(page, "City Water");
  check("A: water item has Overdue badge", (await waterLi.textContent()).includes("Overdue"));
  const gymLi = await liWith(page, "FitLife");
  check("A: paid gym item has Paid badge", (await gymLi.textContent()).includes("Paid"));
  const elecLi = await liWith(page, "BrightVolt");
  check("A: electric item has no due badge",
    !(await elecLi.textContent()).includes("Due soon") && !(await elecLi.textContent()).includes("Overdue"));
  check("A: no duplicate warnings initially", (await page.locator(".dup-warning").count()) === 0);

  // --- Monthly chart: Nov 32.10, Dec 1,411.39; breakdown defaults to Dec ---
  const chartText = await page.textContent("#chartWrap");
  check("A: chart shows Nov 2026 bar USD 32.10", chartText.includes("Nov 2026") && chartText.includes("USD 32.10"));
  check("A: chart shows Dec 2026 bar USD 1,411.39", chartText.includes("Dec 2026") && chartText.includes("USD 1,411.39"));
  let bd = await page.textContent("#tagBreakdown");
  check("A: breakdown defaults to Dec 2026", bd.includes("Dec 2026") && bd.includes("by tag"));
  check("A: breakdown Dec has Rent USD 1,250.00", bd.includes("Rent") && bd.includes("USD 1,250.00"));
  check("A: breakdown Dec has Utilities USD 86.40", bd.includes("Utilities") && bd.includes("USD 86.40"));
  check("A: breakdown Dec has Internet USD 49.99", bd.includes("Internet") && bd.includes("USD 49.99"));
  check("A: breakdown Dec has Subscription USD 25.00", bd.includes("Subscription") && bd.includes("USD 25.00"));
  // Click the Nov bar -> breakdown switches to November.
  await page.locator('.chart-bar[data-month="2026-11"] rect').click();
  await page.waitForFunction(() => document.querySelector("#tagBreakdown").textContent.includes("Nov 2026"), null, { timeout: 5000 });
  bd = await page.textContent("#tagBreakdown");
  check("A: clicking Nov bar shows Nov breakdown Utilities USD 32.10",
    bd.includes("Nov 2026") && bd.includes("Utilities") && bd.includes("USD 32.10"));
  await page.locator('.chart-bar[data-month="2026-12"] rect').click();
  await page.waitForFunction(() => document.querySelector("#tagBreakdown").textContent.includes("Dec 2026"), null, { timeout: 5000 });

  // --- Duplicate (unpaid): save the electric sample again ---
  await page.click('[data-sample="bill-electric.png"]');
  await page.waitForFunction(() => document.querySelector("#fAmount").value === "86.4", null, { timeout: 8000 });
  await page.click("#saveBtn");
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 6, null, { timeout: 5000 });
  check("A: duplicate electric flagged on the new bill",
    (await page.locator("#billList li").nth(0).textContent()).includes(
      "Looks like a duplicate of the Electricity bill — BrightVolt Energy, Nov 2026 (412 kWh) bill — check before paying twice."));
  check("A: exactly 1 duplicate warning after electric re-save",
    (await page.locator(".dup-warning").count()) === 1);
  check("A: chart Dec total now USD 1,497.79 after duplicate electric",
    (await page.textContent("#chartWrap")).includes("USD 1,497.79"));
  check("A: due-soon still 2 after electric re-save",
    (await page.textContent("#dueSoonCount")).includes("2"));

  // --- Mark rent paid: leaves due-soon, shows Paid, chart total unchanged ---
  await (await liWith(page, "Harbor View")).locator(".paid-btn").click();
  await page.waitForFunction(() => document.querySelector("#dueSoonCount").textContent.includes("1"), null, { timeout: 5000 });
  check("A: after Mark paid, due-soon count is 1 (water only)",
    (await page.textContent("#dueSoonCount")).includes("1"));
  check("A: after Mark paid, rent shows Paid badge",
    (await (await liWith(page, "Harbor View")).textContent()).includes("Paid"));
  check("A: after Mark paid, rent button reads Mark unpaid",
    (await (await liWith(page, "Harbor View")).locator(".paid-btn").textContent()) === "Mark unpaid");
  check("A: chart Dec total unchanged by marking paid (still USD 1,497.79)",
    (await page.textContent("#chartWrap")).includes("USD 1,497.79"));

  // --- Duplicate (paid this month): save the rent sample again ---
  await page.click('[data-sample="bill-rent.png"]');
  await page.waitForFunction(() => document.querySelector("#fAmount").value === "1250", null, { timeout: 8000 });
  await page.click("#saveBtn");
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 7, null, { timeout: 5000 });
  check("A: duplicate rent flagged (older rent paid this month)",
    (await page.locator("#billList li").nth(0).textContent()).includes(
      "Looks like a duplicate of the Rent — Harbor View Apartments, Apt 4B, Dec 2026 bill — check before paying twice."));
  check("A: exactly 2 duplicate warnings now", (await page.locator(".dup-warning").count()) === 2);
  check("A: new rent back in due-soon (count 2)",
    (await page.textContent("#dueSoonCount")).includes("2"));
  check("A: chart Dec total now USD 2,747.79",
    (await page.textContent("#chartWrap")).includes("USD 2,747.79"));
  bd = await page.textContent("#tagBreakdown");
  check("A: breakdown Dec Rent now USD 2,500.00", bd.includes("Rent") && bd.includes("USD 2,500.00"));
  check("A: breakdown Dec Utilities now USD 172.80", bd.includes("Utilities") && bd.includes("USD 172.80"));

  // --- Mark the OLD rent unpaid again: it returns to due-soon ---
  const oldRent = page.locator("#billList li", { hasText: "Harbor View" })
    .filter({ has: page.locator(".badge-paid") });
  await oldRent.locator(".paid-btn").click();
  await page.waitForFunction(() => document.querySelector("#dueSoonCount").textContent.includes("3"), null, { timeout: 5000 });
  check("A: after Mark unpaid, due-soon count is 3",
    (await page.textContent("#dueSoonCount")).includes("3"));

  // --- Persistence: reload keeps bills, warnings, paid state ---
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 7, null, { timeout: 5000 });
  check("A: 7 bills persist after reload", (await billCount(page)) === 7);
  check("A: 2 duplicate warnings persist after reload", (await page.locator(".dup-warning").count()) === 2);
  check("A: due-soon count 3 persists after reload", (await page.textContent("#dueSoonCount")).includes("3"));
  check("A: no page/console errors", errs.errors.length === 0, errs.errors.join(" | "));
  await ctx.close();
}

// ================= Context B: fresh profile, full UI flow, frozen today =================
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(FREEZE_DATE);
  const page = await ctx.newPage();
  const errs = newErrors(); errs.attach(page);
  await page.goto(BASE, { waitUntil: "networkidle" });
  check("B: chart empty state shown with no bills",
    (await page.textContent("#chartEmpty")).includes("No bills saved yet"));

  async function saveSample(name, amount) {
    await page.click(`[data-sample="${name}"]`);
    await page.waitForFunction((v) => document.querySelector("#fAmount").value === v, amount, { timeout: 8000 });
    await page.click("#saveBtn");
  }
  await saveSample("bill-electric.png", "86.4");
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 1, null, { timeout: 5000 });
  check("B: due-soon hidden when only electric saved (due in 14 days)",
    await page.isHidden("#dueSoonSection"));
  check("B: chart Dec total USD 86.40 after electric",
    (await page.textContent("#chartWrap")).includes("USD 86.40"));

  await saveSample("bill-internet.png", "49.99");
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 2, null, { timeout: 5000 });
  await saveSample("bill-rent.png", "1250");
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 3, null, { timeout: 5000 });
  check("B: 3 sample bills saved via UI", (await billCount(page)) === 3);
  check("B: due-soon shows rent 'Due in 4 days'",
    (await dueSoonText(page)).includes("Due in 4 days"));
  check("B: chart Dec total USD 1,386.39 for the 3 samples",
    (await page.textContent("#chartWrap")).includes("USD 1,386.39"));
  bd = await page.textContent("#tagBreakdown");
  check("B: breakdown has Rent 1,250.00 / Utilities 86.40 / Internet 49.99",
    bd.includes("USD 1,250.00") && bd.includes("USD 86.40") && bd.includes("USD 49.99"));

  // Mark rent paid via the button, then reload: it stays paid.
  await (await liWith(page, "Harbor View")).locator(".paid-btn").click();
  await page.waitForFunction(() => document.querySelector("#dueSoonSection").hidden, null, { timeout: 5000 });
  check("B: after Mark paid, due-soon section hidden",
    await page.isHidden("#dueSoonSection"));
  check("B: chart total unchanged after Mark paid",
    (await page.textContent("#chartWrap")).includes("USD 1,386.39"));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 3, null, { timeout: 5000 });
  check("B: rent still Paid after reload",
    (await (await liWith(page, "Harbor View")).textContent()).includes("Paid"));
  check("B: due-soon still hidden after reload",
    await page.isHidden("#dueSoonSection"));

  // Mark rent unpaid again, then save electric twice -> duplicate warning.
  await (await liWith(page, "Harbor View")).locator(".paid-btn").click();
  await page.waitForFunction(() => !document.querySelector("#dueSoonSection").hidden, null, { timeout: 5000 });
  check("B: after Mark unpaid, due-soon returns",
    (await dueSoonText(page)).includes("Due in 4 days"));
  await saveSample("bill-electric.png", "86.4");
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 4, null, { timeout: 5000 });
  check("B: re-saved electric flagged as duplicate",
    (await page.locator("#billList li").nth(0).textContent()).includes("Looks like a duplicate"));
  check("B: exactly 1 duplicate warning in the list",
    (await page.locator(".dup-warning").count()) === 1);
  check("B: chart Dec total USD 1,472.79 after duplicate",
    (await page.textContent("#chartWrap")).includes("USD 1,472.79"));
  check("B: no page/console errors", errs.errors.length === 0, errs.errors.join(" | "));
  await ctx.close();
}

// ================= Context C: real clock (control — no date freeze) =================
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(seedBills(SEED_SAMPLES));
  const page = await ctx.newPage();
  const errs = newErrors(); errs.attach(page);
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 3, null, { timeout: 5000 });
  // Expected label computed from the real clock, same way the app does it.
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const due = new Date(2026, 11, 5);
  const days = Math.round((due - today) / 86400000);
  const expected = days < 0 ? "Overdue by " + (-days) + " day" : days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : "Due in " + days + " days";
  check("C: real clock — due-soon shows rent with '" + expected + "'",
    (await dueSoonText(page)).includes(expected));
  check("C: real clock — chart Dec total USD 1,386.39",
    (await page.textContent("#chartWrap")).includes("USD 1,386.39"));
  check("C: real clock — breakdown renders",
    (await page.textContent("#tagBreakdown")).includes("by tag"));
  check("C: no page/console errors", errs.errors.length === 0, errs.errors.join(" | "));
  await ctx.close();
}

// ================= Context D: not-a-duplicate cases, frozen today =================
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(FREEZE_DATE);
  await ctx.addInitScript(seedBills(SEED_D));
  const page = await ctx.newPage();
  const errs = newErrors(); errs.attach(page);
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 6, null, { timeout: 5000 });
  check("D: same desc+amount but older paid in Nov, new due Dec -> NO warning",
    (await page.locator(".dup-warning").count()) === 0);
  check("D: 6 bills loaded, none flagged", (await billCount(page)) === 6);
  check("D: no page/console errors", errs.errors.length === 0, errs.errors.join(" | "));
  await ctx.close();
}

// ================= Context E: mobile 390px, frozen today =================
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(FREEZE_DATE);
  await ctx.addInitScript(seedBills(SEED_SAMPLES));
  const page = await ctx.newPage();
  const errs = newErrors(); errs.attach(page);
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelectorAll("#billList li").length === 3, null, { timeout: 5000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check("E: mobile 390px: no horizontal overflow", !overflow);
  check("E: mobile: due-soon section visible", await page.isVisible("#dueSoonSection"));
  check("E: mobile: Due soon badge visible", await page.locator(".badge-due-soon").first().isVisible());
  check("E: mobile: chart SVG visible", await page.isVisible(".chart-svg"));
  check("E: mobile: tag breakdown visible", await page.isVisible("#tagBreakdown h3"));
  check("E: mobile: Mark paid button visible", await page.locator(".paid-btn").first().isVisible());
  check("E: no page/console errors", errs.errors.length === 0, errs.errors.join(" | "));
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
