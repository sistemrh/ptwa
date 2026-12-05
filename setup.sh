#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "==> .env criado. Preencha MISTRAL_API_KEY antes de continuar:"
  echo "    nano .env"
  echo "    ./setup.sh"
  exit 0
fi

if grep -q "sua-chave-da-mistral" .env; then
  echo "!! Edite .env e defina MISTRAL_API_KEY antes de rodar novamente."
  exit 1
fi

echo "==> Subindo OpenWA + agente..."
docker compose up -d --quiet-pull

echo "==> Aguardando OpenWA gerar a chave de admin..."
API_KEY=""
for i in $(seq 1 30); do
  API_KEY="$(docker compose exec -T openwa-api cat /app/data/.api-key 2>/dev/null || true)"
  [[ -n "$API_KEY" ]] && break
  sleep 2
done
if [[ -z "$API_KEY" ]]; then
  echo "!! Não consegui ler a chave. Veja os logs: docker compose logs openwa-api"
  exit 1
fi

if ! grep -q "^OPENWA_API_KEY=$API_KEY$" .env; then
  echo "==> Gravando OPENWA_API_KEY no .env e reiniciando o agente..."
  sed -i "s/^OPENWA_API_KEY=.*/OPENWA_API_KEY=$API_KEY/" .env
  docker compose up -d agent
fi

SESSION_NAME="meu-bot"
echo "==> Criando sessão '$SESSION_NAME'..."
curl -sf -X POST http://localhost:2785/api/sessions \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $API_KEY" \
  -d "{\"name\": \"$SESSION_NAME\"}" >/dev/null 2>&1 || true

cat <<FIM

============================================================
 OpenWA pronto para testar!

 1. Abra  http://localhost:2785
 2. Faça login com a chave de admin (está no .env):
        grep OPENWA_API_KEY .env
 3. Conecte um número DEDICADO escaneando o QR Code
 4. Cadastre o webhook do agente (substitua {sessionId}):

curl -X POST http://localhost:2785/api/sessions/{sessionId}/webhooks \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: $API_KEY" \\
  -d '{ "url": "http://agent:8090/webhook", "events": ["message.received"], "secret": "veja-OPENWA_WEBHOOK_SECRET-no-.env" }'

 5. Mande uma mensagem para o número conectado — o agente responde.

 Logs:  docker compose logs -f agent
============================================================
FIM
