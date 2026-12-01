// BillScope Round 3 — frontend.
// Privacy rule: an image is sent to /api/extract ONLY when the AI switch is
// ON. When OFF, the upload controls are disabled and nothing leaves the
// browser. Saved bills live in localStorage only.
//
// Round 2: every bill gets a tag (Rent / Utilities / Internet /
// Subscription / Healthcare / Other) and a one-line plain-language reason.
// Live, both come from the gateway AI with the extraction; in mock mode —
// or when the AI returns nothing usable — they come from deterministic
// keyword rules on the description. The rules below are an identical copy
// of the server's suggestTag/tagReason (server.js) and are also used to
// tag saved bills locally when AI is OFF. Tagging a saved bill never
// uploads anything.
//
// Round 3: due-date reminders (Due soon / Overdue badges + a Due soon
// section), Mark paid / Mark unpaid, deterministic duplicate warnings, and
// a monthly spending chart (plain SVG, no library) with a per-tag
// breakdown. All of it is computed on this device from the saved bills
// in localStorage — no network involved.
(function () {
  "use strict";
  var LS_KEY = "billscope.bills.v1";
  var TAGS = ["Rent", "Utilities", "Internet", "Subscription", "Healthcare", "Other"];
  var TAG_REASONS = {
    Rent: "Monthly rent for your home — the same payment every month.",
    Utilities: "A utility bill — power, water or gas for your home this month.",
    Internet: "Your monthly internet bill — keeps your home connected.",
    Subscription: "A recurring subscription — charged again every billing cycle.",
    Healthcare: "A healthcare bill — a clinic, pharmacy or hospital charge.",
    Other: "A bill to check and pay — not a regular monthly charge."
  };

  var aiSwitch = document.getElementById("aiSwitch");
  var aiStatus = document.getElementById("aiStatus");
  var mockBanner = document.getElementById("mockBanner");
  var privacyCard = document.getElementById("privacyCard");
  var dropzone = document.getElementById("dropzone");
  var fileInput = document.getElementById("fileInput");
  var uploadError = document.getElementById("uploadError");
  var resultCard = document.getElementById("resultCard");
  var sourceNote = document.getElementById("sourceNote");
  var previewImg = document.getElementById("previewImg");
  var billForm = document.getElementById("billForm");
  var fAmount = document.getElementById("fAmount");
  var fCurrency = document.getElementById("fCurrency");
  var fDue = document.getElementById("fDue");
  var fDesc = document.getElementById("fDesc");
  var fTag = document.getElementById("fTag");
  var fReason = document.getElementById("fReason");
  var tagHint = document.getElementById("tagHint");
  var saveBtn = document.getElementById("saveBtn");
  var billList = document.getElementById("billList");
  var emptyMsg = document.getElementById("emptyMsg");
  var billCount = document.getElementById("billCount");
  var dueSoonSection = document.getElementById("dueSoonSection");
  var dueSoonList = document.getElementById("dueSoonList");
  var dueSoonCount = document.getElementById("dueSoonCount");
  var chartWrap = document.getElementById("chartWrap");
  var tagBreakdown = document.getElementById("tagBreakdown");
  var chartEmpty = document.getElementById("chartEmpty");

  var mockMode = true; // until /api/status says otherwise
  var currentImage = null; // data URL of the bill being read
  var editingId = null; // id of a saved bill being edited, or null
  var suggestedTag = null; // tag the AI/rules suggested for this form
  var suggestedReason = null;
  var suggestedSource = null;
  var selectedMonth = null; // "YYYY-MM" selected in the monthly chart

  // Identical copy of the server's keyword rules (server.js).
  function suggestTagLocal(description) {
    var d = (description || "").toLowerCase();
    if (/\b(rent|lease|landlord|apartment|flat)\b/.test(d)) return "Rent";
    if (/\b(electric|electricity|power|water|gas|utility|utilities|brightvolt)\b/.test(d)) return "Utilities";
    if (/\b(internet|fiber|fibre|broadband|wifi|wi-fi|metrofiber)\b/.test(d)) return "Internet";
    if (/\b(subscription|streaming|netflix|spotify|monthly plan|membership)\b/.test(d)) return "Subscription";
    if (/\b(hospital|clinic|pharmacy|medical|dental|health|doctor)\b/.test(d)) return "Healthcare";
    return "Other";
  }
  function tagReasonLocal(tag) {
    return TAG_REASONS[tag] || TAG_REASONS.Other;
  }

  function newId() {
    return "b" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  }

  function loadBills() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || "[]"); }
    catch (e) { return []; }
  }
  function saveBills(bills) {
    localStorage.setItem(LS_KEY, JSON.stringify(bills));
  }

  // Round 1 bills have no id/tag/reason. Fill them in locally, once,
  // using the same on-device rules — no network involved.
  function migrateBills() {
    var bills = loadBills();
    var changed = false;
    bills.forEach(function (b) {
      if (!b.id) { b.id = newId(); changed = true; }
      if (!b.tag || TAGS.indexOf(b.tag) === -1) {
        b.tag = suggestTagLocal(b.description);
        b.reason = tagReasonLocal(b.tag);
        b.tagSource = "local";
        changed = true;
      }
      if (typeof b.reason !== "string" || !b.reason) {
        b.reason = tagReasonLocal(b.tag);
        changed = true;
      }
      if (typeof b.paid !== "boolean") { b.paid = false; changed = true; }
      if (b.paidAt === undefined) { b.paidAt = null; changed = true; }
    });
    if (changed) saveBills(bills);
  }

  function fmtMoney(amount, currency) {
    return currency + " " + Number(amount).toLocaleString("en-US",
      { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // ---- Round 3: due dates, paid state, duplicates, monthly chart ----
  // All computed on this device from saved bills — no network involved.
  function parseDueDate(str) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str || "");
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  function todayMidnight() {
    var n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }
  // Whole days from today until the bill is due. Negative = overdue.
  function daysUntilDue(bill) {
    var due = parseDueDate(bill.due_date);
    if (!due) return null;
    return Math.round((due.getTime() - todayMidnight().getTime()) / 86400000);
  }
  // "overdue" | "due-soon" | "paid" | "none".
  // Due soon = unpaid and due within the next 7 days (including today).
  function dueStatus(bill) {
    if (bill.paid) return "paid";
    var days = daysUntilDue(bill);
    if (days === null) return "none";
    if (days < 0) return "overdue";
    if (days <= 7) return "due-soon";
    return "none";
  }
  function daysLabel(days) {
    if (days < 0) return "Overdue by " + (-days) + ((-days) === 1 ? " day" : " days");
    if (days === 0) return "Due today";
    if (days === 1) return "Due tomorrow";
    return "Due in " + days + " days";
  }
  function normalizeDesc(s) {
    return (s || "").toLowerCase().trim().replace(/\s+/g, " ");
  }
  // Duplicate rule (see README): same amount + same normalized description.
  // Only the NEWER bill is flagged, and only when the older matching bill
  // is unpaid, or was paid in the same calendar month as the newer bill's
  // due date. Bills are stored newest-first, so "older" = later in the array.
  function findDuplicateFor(bill, bills, index) {
    var key = normalizeDesc(bill.description);
    if (!key) return null;
    for (var j = index + 1; j < bills.length; j++) {
      var other = bills[j];
      if (Number(other.amount) !== Number(bill.amount)) continue;
      if (normalizeDesc(other.description) !== key) continue;
      if (!other.paid) return other;
      var paidMonth = (other.paidAt || "").slice(0, 7);
      var dueMonth = (bill.due_date || "").slice(0, 7);
      if (paidMonth && paidMonth === dueMonth) return other;
    }
    return null;
  }

  function monthKey(due) { return (due || "").slice(0, 7); } // "YYYY-MM"
  function monthLabel(key) {
    var p = key.split("-");
    return new Date(Number(p[0]), Number(p[1]) - 1, 1)
      .toLocaleDateString("en-US", { month: "short", year: "numeric" });
  }
  function renderBills() {
    var bills = loadBills();
    billList.innerHTML = "";
    emptyMsg.hidden = bills.length !== 0;
    billCount.textContent = bills.length ? "(" + bills.length + ")" : "";
    bills.forEach(function (b, i) {
      var li = document.createElement("li");
      if (b.paid) li.className = "paid-bill";
      var left = document.createElement("div");
      var d = document.createElement("div");
      d.className = "bill-desc";
      d.textContent = b.description;
      var chip = document.createElement("span");
      chip.className = "chip";
      chip.setAttribute("data-tag", b.tag);
      chip.textContent = b.tag;
      var r = document.createElement("div");
      r.className = "bill-reason";
      r.textContent = b.reason || "";
      var m = document.createElement("div");
      m.className = "bill-meta";
      m.textContent = "Added " + new Date(b.addedAt).toLocaleDateString("en-US");
      left.appendChild(d); left.appendChild(chip); left.appendChild(r);
      // Duplicate warning (Round 3): only the newer copy is flagged.
      var dup = findDuplicateFor(b, bills, i);
      if (dup) {
        var w = document.createElement("div");
        w.className = "dup-warning";
        w.textContent = "Looks like a duplicate of the " + dup.description +
          " bill — check before paying twice.";
        left.appendChild(w);
      }
      left.appendChild(m);
      var right = document.createElement("div");
      var amt = document.createElement("div");
      amt.className = "bill-amount";
      amt.textContent = fmtMoney(b.amount, b.currency);
      var due = document.createElement("div");
      due.className = "bill-due";
      due.textContent = "Due " + b.due_date;
      right.appendChild(amt); right.appendChild(due);
      var status = dueStatus(b);
      if (status !== "none") {
        var badge = document.createElement("span");
        badge.className = "badge badge-" + status;
        badge.textContent = status === "overdue" ? "Overdue"
          : status === "due-soon" ? "Due soon" : "Paid";
        right.appendChild(badge);
      }
      var edit = document.createElement("button");
      edit.type = "button";
      edit.className = "secondary small edit-btn";
      edit.textContent = "Edit";
      edit.setAttribute("data-id", b.id);
      edit.addEventListener("click", function () { startEdit(b.id); });
      var paidBtn = document.createElement("button");
      paidBtn.type = "button";
      paidBtn.className = "secondary small paid-btn";
      paidBtn.textContent = b.paid ? "Mark unpaid" : "Mark paid";
      paidBtn.setAttribute("data-id", b.id);
      paidBtn.addEventListener("click", function () { togglePaid(b.id); });
      right.appendChild(edit); right.appendChild(paidBtn);
      li.appendChild(left); li.appendChild(right);
      billList.appendChild(li);
    });
    renderDueSoon(bills);
    renderChart(bills);
  }

  // "Due soon" section: unpaid bills that are overdue or due within 7 days,
  // soonest first. Paid bills never appear here.
  function renderDueSoon(bills) {
    var items = [];
    bills.forEach(function (b) {
      var st = dueStatus(b);
      if (st === "overdue" || st === "due-soon") {
        items.push({ bill: b, days: daysUntilDue(b), status: st });
      }
    });
    items.sort(function (a, b) { return a.days - b.days; });
    if (!items.length) {
      dueSoonSection.hidden = true;
      dueSoonList.innerHTML = "";
      return;
    }
    dueSoonSection.hidden = false;
    dueSoonCount.textContent = "(" + items.length + ")";
    dueSoonList.innerHTML = "";
    items.forEach(function (it) {
      var li = document.createElement("li");
      li.className = "due-item";
      var d = document.createElement("div");
      d.className = "bill-desc";
      d.textContent = it.bill.description;
      var badge = document.createElement("span");
      badge.className = "badge badge-" + it.status;
      badge.textContent = it.status === "overdue" ? "Overdue" : "Due soon";
      var m = document.createElement("div");
      m.className = "bill-meta";
      m.textContent = daysLabel(it.days) + " · " +
        fmtMoney(it.bill.amount, it.bill.currency);
      li.appendChild(d); li.appendChild(badge); li.appendChild(m);
      dueSoonList.appendChild(li);
    });
  }

  function togglePaid(id) {
    var bills = loadBills();
    bills.forEach(function (b) {
      if (b.id === id) {
        b.paid = !b.paid;
        b.paidAt = b.paid ? new Date().toISOString() : null;
      }
    });
    saveBills(bills);
    renderBills();
  }

  // Monthly spending chart: one bar per month (by due date), plain SVG.
  // Click a bar to see that month's breakdown by tag. Totals count every
  // saved bill, paid or not — the chart shows what is owed/spent per month.
  function renderChart(bills) {
    var months = {};
    bills.forEach(function (b) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.due_date || "")) return;
      var k = monthKey(b.due_date);
      if (!months[k]) {
        months[k] = { key: k, total: 0, currency: b.currency, mixed: false, bills: [] };
      }
      months[k].total += Number(b.amount) || 0;
      if (months[k].currency !== b.currency) months[k].mixed = true;
      months[k].bills.push(b);
    });
    var list = Object.keys(months).sort().map(function (k) { return months[k]; });
    if (!list.length) {
      chartWrap.innerHTML = "";
      tagBreakdown.innerHTML = "";
      chartEmpty.hidden = false;
      return;
    }
    chartEmpty.hidden = true;
    if (!selectedMonth || !months[selectedMonth]) {
      selectedMonth = list[list.length - 1].key; // default: latest month
    }
    var max = 0;
    list.forEach(function (m) { if (m.total > max) max = m.total; });
    var w = Math.max(list.length * 96, 280), h = 210, base = 170;
    var svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="chart-svg" ' +
      'role="img" aria-label="Monthly spending bar chart">';
    list.forEach(function (m, i) {
      var bh = max > 0 ? Math.max(6, Math.round((m.total / max) * 120)) : 0;
      var x = 18 + i * 96, bw = 56;
      var sel = m.key === selectedMonth;
      svg += '<g class="chart-bar' + (sel ? ' selected' : '') + '" data-month="' + m.key +
        '" tabindex="0" role="button" aria-label="' + monthLabel(m.key) +
        ', total ' + fmtMoney(m.total, m.currency) + '">';
      svg += '<rect x="' + x + '" y="' + (base - bh) + '" width="' + bw +
        '" height="' + bh + '" rx="4"></rect>';
      svg += '<text x="' + (x + bw / 2) + '" y="' + (base - bh - 8) +
        '" text-anchor="middle" class="chart-value">' +
        fmtMoney(m.total, m.currency) + '</text>';
      svg += '<text x="' + (x + bw / 2) + '" y="' + (base + 18) +
        '" text-anchor="middle" class="chart-label">' + monthLabel(m.key) + '</text></g>';
    });
    svg += '<line x1="8" y1="' + base + '" x2="' + (w - 8) + '" y2="' + base +
      '" class="chart-axis"></line></svg>';
    chartWrap.innerHTML = svg;
    chartWrap.querySelectorAll(".chart-bar").forEach(function (g) {
      g.addEventListener("click", function () {
        selectedMonth = g.getAttribute("data-month");
        renderChart(loadBills());
      });
      g.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectedMonth = g.getAttribute("data-month");
          renderChart(loadBills());
        }
      });
    });
    renderBreakdown(months[selectedMonth]);
  }

  function renderBreakdown(month) {
    var byTag = {};
    month.bills.forEach(function (b) {
      if (!byTag[b.tag]) byTag[b.tag] = { tag: b.tag, total: 0, count: 0 };
      byTag[b.tag].total += Number(b.amount) || 0;
      byTag[b.tag].count++;
    });
    var rows = Object.keys(byTag).map(function (t) { return byTag[t]; })
      .sort(function (a, b) { return b.total - a.total; });
    var html = "<h3>" + monthLabel(month.key) + " — by tag</h3>";
    if (month.mixed) {
      html += '<p class="muted small">Mixed currencies this month — ' +
        'totals are summed as entered.</p>';
    }
    rows.forEach(function (r) {
      var pct = month.total > 0 ? Math.round((r.total / month.total) * 100) : 0;
      html += '<div class="tag-row"><span class="chip" data-tag="' + r.tag + '">' +
        r.tag + '</span>' +
        '<div class="tag-bar-track"><div class="tag-bar" style="width:' + pct + '%"></div></div>' +
        '<span class="tag-total">' + fmtMoney(r.total, month.currency) +
        (r.count > 1 ? " · " + r.count + " bills" : "") + "</span></div>";
    });
    tagBreakdown.innerHTML = html;
  }

  function setAi(on) {
    aiSwitch.checked = on;
    privacyCard.classList.toggle("off", !on);
    dropzone.classList.toggle("disabled", !on);
    if (on) {
      aiStatus.className = "status";
      aiStatus.innerHTML = "AI reading is <b>ON</b> — uploads go to your own gateway only.";
    } else {
      aiStatus.className = "status off";
      aiStatus.innerHTML = "AI reading is <b>OFF</b> — no image leaves this browser. " +
        "Turn AI on to read a bill.";
      hideResult();
    }
  }

  function showError(msg) {
    uploadError.hidden = false;
    uploadError.textContent = msg;
  }
  function clearError() { uploadError.hidden = true; uploadError.textContent = ""; }

  function resetEditState() {
    editingId = null;
    suggestedTag = null; suggestedReason = null; suggestedSource = null;
    saveBtn.textContent = "Save bill";
  }
  function hideResult() {
    resultCard.hidden = true;
    currentImage = null;
    resetEditState();
  }

  function setTagHint(source) {
    if (source === "ai") {
      tagHint.textContent = "Tag suggested by live AI — change it if it's wrong.";
    } else if (source === "local") {
      tagHint.textContent = "Tag suggested by on-device rules — change it if it's wrong.";
    } else {
      tagHint.textContent = "";
    }
  }

  function readBill(dataUrl) {
    // This is the ONLY place an image leaves the browser, and only when ON.
    if (!aiSwitch.checked) {
      showError("AI reading is OFF — turn it on before uploading a bill.");
      return;
    }
    clearError();
    resetEditState();
    sourceNote.textContent = "Reading the bill…";
    resultCard.hidden = false;
    previewImg.src = dataUrl;
    previewImg.hidden = false;
    fAmount.value = ""; fCurrency.value = ""; fDue.value = ""; fDesc.value = "";
    fTag.value = "Other"; fReason.value = ""; setTagHint(null);
    fetch("/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageDataUrl: dataUrl }),
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) throw new Error(res.j.error || "extraction failed");
        var ex = res.j.extraction || {};
        fAmount.value = ex.amount != null ? ex.amount : "";
        fCurrency.value = ex.currency || "";
        fDue.value = ex.due_date || "";
        fDesc.value = ex.description || "";
        // Tag + reason arrive with the extraction (AI live, local rules in
        // mock mode). They are suggestions — the user can change both.
        suggestedTag = (ex.tag && TAGS.indexOf(ex.tag) !== -1) ? ex.tag : suggestTagLocal(ex.description);
        suggestedReason = ex.reason || tagReasonLocal(suggestedTag);
        suggestedSource = ex.tagSource || "local";
        fTag.value = suggestedTag;
        fReason.value = suggestedReason;
        setTagHint(suggestedSource);
        sourceNote.textContent =
          (res.j.source === "mock"
            ? "Mock reading (demo mode) — "
            : "Read by live AI — ") +
          (res.j.note || "");
      })
      .catch(function (err) {
        showError("Could not read this bill: " + err.message);
        hideResult();
      });
  }

  function startEdit(id) {
    var bills = loadBills();
    var b = null;
    bills.forEach(function (x) { if (x.id === id) b = x; });
    if (!b) return;
    clearError();
    resetEditState();
    editingId = id;
    suggestedTag = b.tag; suggestedReason = b.reason; suggestedSource = b.tagSource || "local";
    resultCard.hidden = false;
    previewImg.hidden = true;
    sourceNote.textContent = "Editing a saved bill — nothing is sent anywhere.";
    fAmount.value = b.amount;
    fCurrency.value = b.currency;
    fDue.value = b.due_date;
    fDesc.value = b.description;
    fTag.value = b.tag;
    fReason.value = b.reason || "";
    setTagHint(null);
    tagHint.textContent = "Saved tag — change it here and save again.";
    saveBtn.textContent = "Save changes";
    resultCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function handleFile(file) {
    if (!file) return;
    if (!aiSwitch.checked) {
      showError("AI reading is OFF — turn it on before uploading a bill.");
      return;
    }
    if (!/^image\/(png|jpeg)$/.test(file.type)) {
      showError("Please upload a PNG or JPG image of a bill.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showError("That image is over 10 MB — please use a smaller one.");
      return;
    }
    var reader = new FileReader();
    reader.onload = function () { currentImage = reader.result; readBill(reader.result); };
    reader.readAsDataURL(file);
  }

  function loadSample(name) {
    if (!aiSwitch.checked) {
      showError("AI reading is OFF — turn it on before loading a sample bill.");
      return;
    }
    fetch("/samples/" + name)
      .then(function (r) { if (!r.ok) throw new Error("sample not found"); return r.blob(); })
      .then(function (blob) {
        var reader = new FileReader();
        reader.onload = function () { currentImage = reader.result; readBill(reader.result); };
        reader.readAsDataURL(blob);
      })
      .catch(function (err) { showError("Could not load the sample: " + err.message); });
  }

  aiSwitch.addEventListener("change", function () { setAi(aiSwitch.checked); });
  dropzone.addEventListener("click", function () {
    if (aiSwitch.checked) fileInput.click();
    else showError("AI reading is OFF — turn it on before uploading a bill.");
  });
  dropzone.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      if (aiSwitch.checked) fileInput.click();
      else showError("AI reading is OFF — turn it on before uploading a bill.");
    }
  });
  fileInput.addEventListener("change", function () {
    handleFile(fileInput.files[0]);
    fileInput.value = "";
  });
  dropzone.addEventListener("dragover", function (e) { e.preventDefault(); dropzone.classList.add("drag"); });
  dropzone.addEventListener("dragleave", function () { dropzone.classList.remove("drag"); });
  dropzone.addEventListener("drop", function (e) {
    e.preventDefault();
    dropzone.classList.remove("drag");
    handleFile(e.dataTransfer.files[0]);
  });
  document.addEventListener("paste", function (e) {
    var items = (e.clipboardData || window.clipboardData || {}).items || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.indexOf("image/") === 0) {
        handleFile(items[i].getAsFile());
        return;
      }
    }
  });
  document.querySelectorAll("[data-sample]").forEach(function (btn) {
    btn.addEventListener("click", function () { loadSample(btn.getAttribute("data-sample")); });
  });

  billForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var bills = loadBills();
    var tag = fTag.value;
    var reason = fReason.value.trim();
    if (!reason) reason = tagReasonLocal(tag);
    var changedVsSuggestion = (suggestedTag !== null) &&
      (tag !== suggestedTag || reason !== suggestedReason);
    if (editingId) {
      // Editing a saved bill: update it in place.
      bills.forEach(function (b) {
        if (b.id === editingId) {
          var edited = (tag !== b.tag || reason !== (b.reason || ""));
          b.amount = Number(fAmount.value);
          b.currency = fCurrency.value.toUpperCase();
          b.due_date = fDue.value;
          b.description = fDesc.value.trim();
          b.tag = tag;
          b.reason = reason;
          if (edited) b.tagSource = "edited";
        }
      });
    } else {
      bills.unshift({
        id: newId(),
        amount: Number(fAmount.value),
        currency: fCurrency.value.toUpperCase(),
        due_date: fDue.value,
        description: fDesc.value.trim(),
        tag: tag,
        reason: reason,
        tagSource: changedVsSuggestion ? "edited" : (suggestedSource || "local"),
        paid: false,
        paidAt: null,
        addedAt: new Date().toISOString(),
      });
    }
    saveBills(bills);
    renderBills();
    hideResult();
  });
  document.getElementById("discardBtn").addEventListener("click", hideResult);
  document.getElementById("clearBtn").addEventListener("click", function () {
    if (window.confirm("Delete all saved bills?")) {
      saveBills([]);
      renderBills();
    }
  });

  fetch("/api/status").then(function (r) { return r.json(); }).then(function (s) {
    mockMode = !!s.mockMode;
    mockBanner.hidden = !mockMode;
  }).catch(function () { mockBanner.hidden = false; });

  setAi(true);
  migrateBills();
  renderBills();
})();
