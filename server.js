// BillScope Round 2 — tiny backend (Node, zero dependencies).
//
// Serves the static demo and proxies bill-image extraction to sydear's own
// gateway (OpenAI-compatible chat completions). The gateway API key is NEVER
// committed: it comes from the BILLSCOPE_GATEWAY_KEY environment variable.
// When no key is configured the server runs in clearly-labelled MOCK mode:
// the 3 sample bills return fixed mock readings (matched by image SHA-256)
// and any other image returns empty fields with an honest note. Mock mode
// is always labelled as mock in the API response and in the UI.
//
// Round 2: every extraction also returns a tag (Rent / Utilities /
// Internet / Subscription / Healthcare / Other) and a one-line plain-
// language reason. Live, both come from the gateway AI in the same vision
// call; when the AI returns nothing usable — or in mock mode — they come
// from deterministic keyword rules on the description (suggestTag /
// tagReason below). The frontend keeps an identical copy of those rules
// for tagging saved bills locally when AI is OFF.
//
//   BILLSCOPE_GATEWAY_URL  default https://api.sydear.space
//   BILLSCOPE_GATEWAY_KEY  gateway API key (sk-...); unset => mock mode
//   BILLSCOPE_MODEL        default sydear-photon
//   PORT                   default 8080
//
// Run:  node server.js        then open http://localhost:8080/
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8080);
const GATEWAY_URL = (process.env.BILLSCOPE_GATEWAY_URL || "https://api.sydear.space").replace(/\/$/, "");
const GATEWAY_KEY = process.env.BILLSCOPE_GATEWAY_KEY || "";
const MODEL = process.env.BILLSCOPE_MODEL || "sydear-photon";
const MOCK_MODE = !GATEWAY_KEY;

const PUBLIC_DIR = path.join(__dirname, "public");
const SAMPLES_DIR = path.join(__dirname, "samples");

// Mock readings for the 3 sample bills, keyed by SHA-256 of the PNG bytes.
// These values match exactly what is printed on each sample image.
const MOCK_TABLE = {
  "e8942d1c4db8e04fa6b93bab0544cc4d0748aae0bdd22d80a97ad373bb17ced6": {
    amount: 86.40, currency: "USD", due_date: "2026-12-15",
    description: "Electricity bill — BrightVolt Energy, Nov 2026 (412 kWh)",
  },
  "d400348b890f5c59cdcfee0075d1a943aecedbfe1818759a341911025cef6c38": {
    amount: 49.99, currency: "USD", due_date: "2026-12-20",
    description: "Internet bill — MetroFiber Fiber 500 Mbps, Dec 2026",
  },
  "f7723bff0079c9c016581c3055c10c870e6b319ec6eea472abdcd9e09864f3a5": {
    amount: 1250.00, currency: "USD", due_date: "2026-12-05",
    description: "Rent — Harbor View Apartments, Apt 4B, Dec 2026",
  },
};

// Allowed tags. The same list is used by the AI prompt, the local
// fallback rules below, and the tag dropdown in the frontend — keep the
// three in sync.
const TAGS = ["Rent", "Utilities", "Internet", "Subscription", "Healthcare", "Other"];

const TAG_REASONS = {
  Rent: "Monthly rent for your home — the same payment every month.",
  Utilities: "A utility bill — power, water or gas for your home this month.",
  Internet: "Your monthly internet bill — keeps your home connected.",
  Subscription: "A recurring subscription — charged again every billing cycle.",
  Healthcare: "A healthcare bill — a clinic, pharmacy or hospital charge.",
  Other: "A bill to check and pay — not a regular monthly charge.",
};

// Deterministic local fallback: keyword rules on the description.
// Used in mock mode, and whenever the AI returns no usable tag/reason.
// The frontend has an identical copy for tagging saved bills locally.
function suggestTag(description) {
  const d = (description || "").toLowerCase();
  if (/\b(rent|lease|landlord|apartment|flat)\b/.test(d)) return "Rent";
  if (/\b(electric|electricity|power|water|gas|utility|utilities|brightvolt)\b/.test(d)) return "Utilities";
  if (/\b(internet|fiber|fibre|broadband|wifi|wi-fi|metrofiber)\b/.test(d)) return "Internet";
  if (/\b(subscription|streaming|netflix|spotify|monthly plan|membership)\b/.test(d)) return "Subscription";
  if (/\b(hospital|clinic|pharmacy|medical|dental|health|doctor)\b/.test(d)) return "Healthcare";
  return "Other";
}
function tagReason(tag) {
  return TAG_REASONS[tag] || TAG_REASONS.Other;
}

// Validate an AI-supplied tag/reason, falling back to the local rules.
// Returns { tag, reason, tagSource } where tagSource is "ai" or "local".
function finalizeTagging(parsed) {
  const desc = parsed.description || "";
  const aiTag = typeof parsed.tag === "string" ? parsed.tag.trim() : "";
  const aiReason = typeof parsed.reason === "string" ? parsed.reason.trim() : "";
  const tag = TAGS.includes(aiTag) ? aiTag : suggestTag(desc);
  const reason = aiReason ? aiReason.slice(0, 200) : tagReason(tag);
  const tagSource = (TAGS.includes(aiTag) && aiReason) ? "ai" : "local";
  return { tag, reason, tagSource };
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body);
}

function extractJsonObject(text) {
  // The model is asked for JSON only; be defensive and pull the first {...}.
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function extractViaGateway(imageDataUrl) {
  const prompt =
    "Read this bill image and return ONLY a JSON object with these fields, " +
    "no other text: amount (number, the total amount due), currency " +
    '(3-letter code like "USD"), due_date (the payment due date as ' +
    'YYYY-MM-DD), description (one short line: what the bill is for, ' +
    "e.g. \"Electricity bill — BrightVolt Energy, Nov 2026\"), " +
    "tag (exactly one of: Rent, Utilities, Internet, Subscription, " +
    "Healthcare, Other — pick the best fit for this bill), reason (one " +
    "plain-language sentence saying what this bill is and why it is paid, " +
    "e.g. \"Monthly rent for your flat — the same amount every month.\"). " +
    "If a field is not visible, use null for it.";
  const r = await fetch(`${GATEWAY_URL}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${GATEWAY_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "user", content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: imageDataUrl } },
        ] },
      ],
      temperature: 0,
      max_tokens: 512,
    }),
  });
  const text = await r.text();
  if (!r.ok) {
    throw new Error(`gateway HTTP ${r.status}: ${text.slice(0, 200)}`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("gateway returned non-JSON");
  }
  const content = data?.choices?.[0]?.message?.content || "";
  const parsed = extractJsonObject(typeof content === "string" ? content : "");
  if (!parsed) throw new Error("gateway reply did not contain a JSON object");
  const { tag, reason, tagSource } = finalizeTagging(parsed);
  return {
    amount: parsed.amount ?? null,
    currency: parsed.currency ?? null,
    due_date: parsed.due_date ?? null,
    description: parsed.description ?? null,
    tag,
    reason,
    tagSource,
  };
}

function extractMock(imageDataUrl) {
  const b64 = (imageDataUrl.split(",")[1] || "");
  const hash = crypto.createHash("sha256").update(Buffer.from(b64, "base64")).digest("hex");
  const known = MOCK_TABLE[hash];
  if (known) {
    // Mock mode: tag + reason come from the same deterministic local rules
    // the live path falls back to — the AI is not involved at all here.
    const { tag, reason, tagSource } = finalizeTagging(known);
    return { extraction: { ...known, tag, reason, tagSource }, note: "Mock reading of a known sample bill." };
  }
  return {
    extraction: { amount: null, currency: null, due_date: null, description: null, tag: "Other", reason: "", tagSource: "local" },
    note: "Mock mode cannot read new images — set BILLSCOPE_GATEWAY_KEY for live AI reading. Fill the fields in yourself.",
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (req.method === "GET" && url.pathname === "/api/status") {
    return sendJson(res, 200, {
      mockMode: MOCK_MODE,
      gatewayUrl: GATEWAY_URL,
      model: MODEL,
      gatewayConfigured: !MOCK_MODE,
    });
  }

  if (req.method === "POST" && url.pathname === "/api/extract") {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 12 * 1024 * 1024) req.destroy(); });
    req.on("end", async () => {
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        return sendJson(res, 400, { error: "invalid JSON body" });
      }
      const imageDataUrl = payload.imageDataUrl || "";
      if (typeof imageDataUrl !== "string" || !imageDataUrl.startsWith("data:image/")) {
        return sendJson(res, 400, { error: "imageDataUrl (data:image/...) is required" });
      }
      try {
        if (MOCK_MODE) {
          const { extraction, note } = extractMock(imageDataUrl);
          return sendJson(res, 200, { source: "mock", extraction, note });
        }
        const extraction = await extractViaGateway(imageDataUrl);
        return sendJson(res, 200, {
          source: "gateway",
          extraction,
          note: `Read by ${MODEL} through your own gateway. Check the values against the image before saving.`,
        });
      } catch (err) {
        console.error("extract failed:", err.message);
        return sendJson(res, 502, { error: "extraction failed: " + err.message });
      }
    });
    return;
  }

  // Static files: / -> public/index.html, /samples/* -> samples/
  if (req.method === "GET") {
    let filePath;
    if (url.pathname === "/") filePath = path.join(PUBLIC_DIR, "index.html");
    else if (url.pathname.startsWith("/samples/")) {
      filePath = path.join(SAMPLES_DIR, path.basename(url.pathname));
    } else {
      filePath = path.join(PUBLIC_DIR, path.basename(url.pathname));
    }
    const ext = path.extname(filePath);
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        return res.end("not found");
      }
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      res.end(data);
    });
    return;
  }

  res.writeHead(405, { "Content-Type": "text/plain" });
  res.end("method not allowed");
});

server.listen(PORT, () => {
  console.log(`BillScope demo listening on http://localhost:${PORT}/`);
  console.log(`Gateway: ${GATEWAY_URL} model=${MODEL} ` +
    (MOCK_MODE ? "(MOCK MODE — no BILLSCOPE_GATEWAY_KEY set)" : "(live gateway mode)"));
});
