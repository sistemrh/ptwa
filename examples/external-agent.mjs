const OPENWA_URL = process.env.OPENWA_URL || "http://localhost:2785";
const LISTEN_PORT = Number(process.env.LISTEN_PORT || 8095);
const API_KEY = process.env.OPENWA_API_KEY;
if (!API_KEY) {
  console.error("Defina OPENWA_API_KEY");
  process.exit(1);
}

const headers = { "Content-Type": "application/json", "X-API-Key": API_KEY };

async function sendText(sessionId, chatId, text) {
  const res = await fetch(`${OPENWA_URL}/api/sessions/${sessionId}/messages/send-text`, {
    method: "POST",
    headers,
    body: JSON.stringify({ chatId, text }),
  });
  if (!res.ok) throw new Error(`send ${res.status}: ${await res.text()}`);
  return res.json();
}

async function registerWebhook(sessionId, url, secret) {
  const res = await fetch(`${OPENWA_URL}/api/sessions/${sessionId}/webhooks`, {
    method: "POST",
    headers,
    body: JSON.stringify({ url, events: ["message.received"], secret }),
  });
  if (!res.ok) throw new Error(`webhook ${res.status}: ${await res.text()}`);
  return res.json();
}

import http from "node:http";
import crypto from "node:crypto";

const SECRET = process.env.OPENWA_WEBHOOK_SECRET || "";
const processed = new Set();

function handleEvent(event) {
  if (event.event !== "message.received") return;
  const sessionId = event.sessionId ?? event.session;
  const msg = event.data ?? event.payload ?? event;
  const chatId = msg.chatId ?? msg.from;
  const key = event.delivery?.idempotencyKey ?? msg.id ?? `${sessionId}:${chatId}:${msg.body}`;
  if (msg.fromMe || processed.has(key)) return;
  processed.add(key);

  console.log(`recebido de ${chatId} (sessao ${sessionId}): ${msg.body}`);

  // Seu agente processa aqui e responde:
  // await sendText(sessionId, chatId, `echo: ${msg.body}`);
}

http
  .createServer((req, res) => {
    if (req.method !== "POST" || req.url !== "/webhook") {
      res.writeHead(404).end();
      return;
    }
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (SECRET) {
        const sig = (req.headers["x-openwa-signature"] || "").replace(/^sha256=/, "");
        const expected = crypto.createHmac("sha256", SECRET).update(raw).digest("hex");
        const a = Buffer.from(expected);
        const b = Buffer.from(sig);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          res.writeHead(401).end();
          return;
        }
      }
      res.writeHead(202).end();
      try {
        handleEvent(JSON.parse(raw));
      } catch (err) {
        console.error("evento invalido:", err.message);
      }
    });
  })
  .listen(LISTEN_PORT, () => {
    console.log(`recebendo webhooks em :${LISTEN_PORT}/webhook`);
    console.log(`enviando via ${OPENWA_URL}/api/sessions/{id}/messages/send-text`);
  });
