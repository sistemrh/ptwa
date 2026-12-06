#!/usr/bin/env bash
# Configuração completa do Codespace em um comando: bash s.sh
set -u
cd "$(dirname "$0")"

echo "==> 1/4 Publicando a porta 2785..."
if [ -n "${CODESPACE_NAME:-}" ] && gh codespace ports visibility 2785:public -c "$CODESPACE_NAME" >/dev/null 2>&1; then
  echo "    porta pública ok"
else
  echo "    (via CLI falhou; se precisar, aba PORTS -> 2785 -> Public)"
fi

echo "==> 2/4 Garantindo containers no ar..."
docker compose up -d
sleep 3

API_KEY="$(docker compose exec -T openwa-api cat /app/data/.api-key 2>/dev/null || true)"
if [ -z "$API_KEY" ]; then
  echo "    ERRO: chave de admin não encontrada; rode 'docker compose logs openwa-api'"
  exit 1
fi

echo "==> 3/4 Iniciando sessão 'meu-bot' e criando webhook..."
SESSION_ID="$(curl -sf "http://localhost:2785/api/sessions" -H "X-API-Key: $API_KEY" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const j=JSON.parse(d);const a=Array.isArray(j)?j:(j.data??j.sessions??[]);const m=a.find(s=>s.name==="meu-bot");console.log((m??a[0])?.id??"")}catch{console.log("")}})')"
if [ -n "$SESSION_ID" ]; then
  curl -sf -X POST "http://localhost:2785/api/sessions/$SESSION_ID/start" -H "X-API-Key: $API_KEY" >/dev/null 2>&1 || true
  SECRET="$(grep '^OPENWA_WEBHOOK_SECRET=' .env 2>/dev/null | cut -d= -f2)"
  [ -z "$SECRET" ] && SECRET="um-segredo-aleatorio-para-hmac"
  curl -sf -X POST "http://localhost:2785/api/sessions/$SESSION_ID/webhooks" \
    -H "Content-Type: application/json" -H "X-API-Key: $API_KEY" \
    -d "{\"url\":\"http://agent:8090/webhook\",\"events\":[\"message.received\"],\"secret\":\"$SECRET\"}" >/dev/null 2>&1 && echo "    webhook ok" || echo "    webhook: já existe ou falhou (confira no dashboard)"
else
  echo "    ERRO: sessão não encontrada"
fi

echo "==> 4/4 Status do agente de IA..."
if grep -q '^LLM_API_KEY=sk-or-v1-' .env 2>/dev/null; then
  echo "    chave LLM configurada"
else
  echo "    AVISO: LLM_API_KEY ausente no .env — o agente recebe mensagens mas só responde depois de você colar a chave no arquivo .env (pelo editor de arquivos)"
fi

URL="https://${CODESPACE_NAME:-SEU-CODESPACE}-2785.app.github.dev"
echo "$API_KEY" > CHAVE-ADMIN.txt
echo "$URL" > DASHBOARD-URL.txt
echo ""
echo "================================================"
echo " DASHBOARD: $URL"
echo " CHAVE ADMIN: $API_KEY"
echo " SESSÃO: ${SESSION_ID:-?}"
echo ""
echo " Agora abra o dashboard, faça login com a chave"
echo " e escaneie o QR da sessão 'meu-bot'."
echo "================================================"
