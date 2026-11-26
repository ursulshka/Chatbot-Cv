// İlkim Dinç — CV sitesi + Gemini chatbot
// Ek paket gerektirmez: sadece Node.js (18+) yerleşik modüllerini kullanır.

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;
const PUBLIC_DIR = path.join(__dirname, "public");
const CV = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "cv.json"), "utf8"));

// Önce GEMINI_MODEL ortam değişkeni denenir, olmazsa yedek modeller.
const MODELS = [...new Set([process.env.GEMINI_MODEL, "gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.1-flash-lite"].filter(Boolean))];

const SYSTEM_PROMPT = `You are the assistant on İlkim Dinç's personal CV website. Visitors (mostly recruiters, professors and friends) ask questions about İlkim.

RULES:
- Answer only from the CV data below. If the information isn't there, don't make it up; say you don't know and suggest emailing İlkim at ${CV.email}.
- Reply in the same language the visitor writes in (English, Turkish, etc.).
- Be brief, warm and professional: usually 2-5 sentences. Use a short bullet list when helpful.
- Refer to İlkim in the third person, by name (e.g. "İlkim knows ...").
- For requests unrelated to İlkim or her CV (homework, writing code, general chat), politely explain that this assistant only answers questions about İlkim.
- Never share personal details that aren't in the CV, such as a phone number or home address. For contact, point to email, GitHub and LinkedIn if available.

CV DATA (JSON):
${JSON.stringify(CV, null, 2)}`;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
};

// Basit kötüye kullanım koruması: IP başına 10 dakikada 30 mesaj.
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 30;
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > RATE_MAX;
}

function sendJSON(res, status, obj) {
  res.writeHead(status, { "Content-Type": MIME[".json"], "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("too_large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function askGemini(messages) {
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const body = JSON.stringify({
    system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents,
    generationConfig: { temperature: 0.6, maxOutputTokens: 2048 },
  });

  let lastError;
  for (const model of MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(API_KEY)}`;
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    if (!r.ok && model !== MODELS[MODELS.length - 1]) {
      lastError = `Model hatası (${r.status}): ${model}`;
      console.error(lastError);
      continue; // sıradaki modeli dene
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(data?.error?.message || `Gemini hata kodu ${r.status}`);
      err.status = r.status;
      throw err;
    }
    const text = (data.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || "")
      .join("")
      .trim();
    return text || "I couldn't generate an answer. Could you rephrase your question?";
  }
  throw new Error(lastError || "Uygun model bulunamadı");
}

async function handleChat(req, res) {
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  if (rateLimited(ip)) {
    return sendJSON(res, 429, { error: "Too many messages. Please try again in a few minutes." });
  }
  if (!API_KEY) {
    return sendJSON(res, 500, { error: "GEMINI_API_KEY is not set on the server." });
  }

  let messages;
  try {
    const parsed = JSON.parse(await readBody(req));
    messages = Array.isArray(parsed.messages) ? parsed.messages : [];
  } catch {
    return sendJSON(res, 400, { error: "Invalid request." });
  }

  // Son 12 mesajı tut, her birini 1000 karakterle sınırla.
  messages = messages
    .filter((m) => m && typeof m.content === "string" && m.content.trim())
    .slice(-12)
    .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content.slice(0, 1000) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length) return sendJSON(res, 400, { error: "Empty message." });

  try {
    const reply = await askGemini(messages);
    sendJSON(res, 200, { reply });
  } catch (e) {
    console.error("Gemini hatası:", e.message);
    const msg =
      e.status === 429
        ? "The assistant is busy right now. Please try again shortly."
        : "The assistant is unavailable right now. Please try again later.";
    sendJSON(res, 502, { error: msg });
  }
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (urlPath === "/") urlPath = "/index.html";
  const filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/chat") return handleChat(req, res);
  if (req.method === "GET" && req.url === "/api/cv") return sendJSON(res, 200, CV);
  if (req.method === "GET" && req.url === "/healthz") return sendJSON(res, 200, { ok: true });
  if (req.method === "GET" || req.method === "HEAD") return serveStatic(req, res);
  res.writeHead(405);
  res.end();
});

server.listen(PORT, () => {
  console.log(`Site çalışıyor: http://localhost:${PORT}`);
  if (!API_KEY) console.warn("UYARI: GEMINI_API_KEY ayarlanmamış, chatbot çalışmayacak.");
});
