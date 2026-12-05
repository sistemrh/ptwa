import { spawn } from "node:child_process";
import http from "node:http";
import crypto from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SECRET = "demo-secret";
const PORT_AGENT = 8090;
const PORT_LLM = 8091;
const PORT_WA = 8085;

const here = dirname(fileURLToPath(import.meta.url));
const agentPath = join(here, "..", "agent", "agent.js");

const logs = { llm: [], wa: [] };

function server(port, tag, handler) {
  return new Promise((resolve) => {
    const s = http
      .createServer((req, res) => {
        let raw = "";
        req.on("data", (c) => (raw += c));
        req.on("end", () => handler(req, res, raw));
      })
      .listen(port, () => resolve(s));
    s.tag = tag;
  });
}

const llm = await server(PORT_LLM, "llm", (req, res, raw) => {
  const body = JSON.parse(raw);
  const msg = body.messages[body.messages.length - 1].content;
  logs.llm.push(msg);
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      choices: [{ message: { role: "assistant", content: "Oi! Sim, atendemos no sábado das 9h às 13h. 😊" } }],
    }),
  );
});

const wa = await server(PORT_WA, "wa", (req, res, raw) => {
  if (req.method === "POST" && req.url.includes("/send-text")) {
    const body = JSON.parse(raw);
    logs.wa.push(body);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: "wamid.demo", chatId: body.chatId, text: body.text }));
    return;
  }
  res.writeHead(404).end();
});

const agent = spawn(process.execPath, [agentPath], {
  env: {
    ...process.env,
    LLM_API_KEY: "demo",
    LLM_BASE_URL: `http://127.0.0.1:${PORT_LLM}`,
    OPENWA_API_KEY: "demo",
    OPENWA_URL: `http://127.0.0.1:${PORT_WA}`,
    OPENWA_WEBHOOK_SECRET: SECRET,
    PORT: String(PORT_AGENT),
  },
  stdio: ["ignore", "inherit", "inherit"],
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await wait(1000);

console.log("\n──────── DEMO: fluxo completo, sem WhatsApp e sem LLM real ────────\n");
console.log('📩 Cliente manda: "Olá! Vocês atendem no sábado?"');

const event = {
  event: "message.received",
  sessionId: "demo-session",
  delivery: { idempotencyKey: "demo-1" },
  data: { id: "wamid.demo1", chatId: "5511988887777@c.us", body: "Olá! Vocês atendem no sábado?", fromMe: false },
};
const body = JSON.stringify(event);
const sig = "sha256=" + crypto.createHmac("sha256", SECRET).update(body).digest("hex");

const res = await fetch(`http://127.0.0.1:${PORT_AGENT}/webhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-OpenWA-Signature": sig },
  body,
});
console.log(`\n→ webhook entregue ao agente: HTTP ${res.status}`);

await wait(1500);

console.log("\n──────── RESULTADO ────────\n");
console.log("1. Agente chamou o LLM com a mensagem:", logs.llm[0] ? "✅" : "❌");
console.log("2. Resposta entregue no WhatsApp:", logs.wa[0] ? "✅" : "❌");
if (logs.wa[0]) {
  console.log(`   📤 para ${logs.wa[0].chatId}: "${logs.wa[0].text}"`);
}
console.log(
  logs.wa[0] && logs.llm[0]
    ? "\n✅ DEMO OK — o pipeline (webhook → HMAC → LLM → resposta) está funcionando."
    : "\n❌ DEMO FALHOU — verifique os logs acima.",
);

agent.kill();
llm.close();
wa.close();
process.exit(logs.wa[0] && logs.llm[0] ? 0 : 1);
