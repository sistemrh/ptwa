#!/usr/bin/env bash
# Executado automaticamente pelo Codespace (postCreate/postStart).
set -u

[ -f .env ] || cp .env.example .env

if grep -q "sua-chave-kimi-moonshot\|sua-chave-de-llm" .env 2>/dev/null; then
  echo "⚠️  Edite .env e defina LLM_API_KEY (chave OpenRouter sk-or-v1-...) para o agente responder."
fi

docker compose up -d

for i in $(seq 1 30); do
  API_KEY="$(docker compose exec -T openwa-api cat /app/data/.api-key 2>/dev/null || true)"
  [ -n "$API_KEY" ] && break
  sleep 2
done

if [ -n "${API_KEY:-}" ] && [ -n "${CODESPACE_NAME:-}" ]; then
  gh codespace ports visibility 2785:public -c "$CODESPACE_NAME" >/dev/null 2>&1 || true
  curl -sf -X POST "http://localhost:2785/api/sessions" \
    -H "Content-Type: application/json" -H "X-API-Key: $API_KEY" \
    -d '{"name": "meu-bot"}' >/dev/null 2>&1 || true
  echo "✅ Gateway no ar. Dashboard (porta pública): https://$CODESPACE_NAME-2785.app.github.dev"
  echo "   Chave admin: $API_KEY"
  echo "   Próximo: pareie o WhatsApp (QR) e valide com: bash scripts/test.sh"
  echo "   curl -X POST http://localhost:2785/api/sessions/\$(curl -s http://localhost:2785/api/sessions -H \"X-API-Key: $API_KEY\" | head -c 200)/webhooks ..."
else
  echo "⚠️  Codespace fora do GitHub CLI ou gateway não subiu; rode 'docker compose up -d' e veja os logs."
fi
