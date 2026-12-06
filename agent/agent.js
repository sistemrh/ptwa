import http from "node:http";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";

const config = {
  openwaUrl: process.env.OPENWA_URL || "http://openwa-api:2785",
  apiKey: process.env.OPENWA_API_KEY || readApiKey(),
  webhookSecret: process.env.OPENWA_WEBHOOK_SECRET || "",
  llmApiKey: process.env.LLM_API_KEY || process.env.MISTRAL_API_KEY || "",
  llmBaseUrl: (process.env.LLM_BASE_URL || "https://openrouter.ai/api").replace(/\/$/, ""),
  model: process.env.LLM_MODEL || "baidu/ernie-5.5-flash-preview:free",
  systemPrompt:
    process.env.AGENT_SYSTEM_PROMPT ||
    "Você é um assistente de atendimento pelo WhatsApp. Responda de forma breve, cordial e útil. Use no máximo 3 frases.",
  sessionAllowlist: (process.env.AGENT_SESSIONS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  chatAllowlist: (process.env.AGENT_CHATS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  port: Number(process.env.PORT || 8090),
};

function readApiKey() {
  try {
    return readFileSync("/run/openwa/.api-key", "utf8").trim();
  } catch {
    return "";
  }
}

function verifyHmac(rawBody, signature, secret) {
  if (!secret) return true;
  if (!signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.replace(/^sha256=/, ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function callLlm(history) {
  const res = await fetch(`${config.llmBaseUrl}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.llmApiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: "system", content: config.systemPrompt }, ...history],
      max_tokens: 400,
    }),
  });
  if (!res.ok) {
    throw new Error(`LLM API ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  const message = data.choices?.[0]?.message;
  const content = message?.content ?? message?.reasoning ?? "";
  if (!content.trim()) {
    throw new Error(`LLM API: resposta vazia (${data.model ?? config.model})`);
  }
  return content.trim();
}

async function sendText(sessionId, chatId, text) {
  const res = await fetch(`${config.openwaUrl}/api/sessions/${sessionId}/messages/send-text`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": config.apiKey,
    },
    body: JSON.stringify({ chatId, text }),
  });
  if (!res.ok) {
    throw new Error(`OpenWA send ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

const recent = new Map();
const COOLDOWN_MS = 2000;
function isDuplicate(id) {
  if (!id) return false;
  if (recent.has(id)) return true;
  recent.set(id, Date.now());
  if (recent.size > 5000) {
    const cutoff = Date.now() - 60000;
    for (const [k, t] of recent) if (t < cutoff) recent.delete(k);
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200).end("ok");
    return;
  }

  if (req.method !== "POST" || req.url !== "/webhook") {
    res.writeHead(404).end();
    return;
  }

  let raw = "";
  for await (const chunk of req) raw += chunk;

  if (!verifyHmac(raw, req.headers["x-openwa-signature"], config.webhookSecret)) {
    console.warn("webhook: assinatura HMAC invalida");
    res.writeHead(401).end();
    return;
  }

  res.writeHead(202).end();

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return;
  }

  if (event.event !== "message.received") return;

  const sessionId = event.sessionId ?? event.session ?? event.sessionName;
  const msg = event.data ?? event.payload ?? event;
  const chatId = msg.chatId ?? msg.from;
  const fromMe = msg.fromMe ?? msg.self ?? false;
  const body = msg.body ?? msg.text ?? msg.content ?? "";

  if (!sessionId || !chatId || fromMe || !body) return;
  if (config.sessionAllowlist.length && !config.sessionAllowlist.includes(String(sessionId))) return;
  if (config.chatAllowlist.length && !config.chatAllowlist.includes(String(chatId))) return;
  if (isDuplicate(msg.id ?? `${sessionId}:${chatId}:${body}`)) return;

  try {
    console.log(`mensagem de ${chatId} na sessao ${sessionId}`);
    const reply = await callLlm([{ role: "user", content: body }]);
    await sendText(sessionId, chatId, reply);
    console.log(`resposta enviada para ${chatId}`);
  } catch (err) {
    console.error("falha ao processar mensagem:", err.message);
  }
});

server.listen(config.port, () => {
  console.log(`agente OpenWA ouvindo na porta ${config.port}`);
  if (!config.apiKey) console.warn("AVISO: OPENWA_API_KEY nao definida");
  if (!config.llmApiKey) console.warn("AVISO: LLM_API_KEY nao definida");
});
