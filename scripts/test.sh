#!/usr/bin/env bash
# Diagnostico completo em um comando: bash scripts/test.sh
# Testa as 3 partes do sistema SEM precisar do WhatsApp pareado.
set -u
cd "$(dirname "$0")/.."

PASS=0; FAIL=0
ok()   { echo "  ✅ $1"; PASS=$((PASS+1)); }
bad()  { echo "  ❌ $1"; FAIL=$((FAIL+1)); }

echo "==> 1/3 Agente de IA (/health)"
HEALTH="$(curl -sf -m 5 http://localhost:8090/health 2>/dev/null || true)"
[ "$HEALTH" = "ok" ] && ok "agente no ar na porta 8090" || bad "agente nao responde (rode: docker compose up -d)"

echo "==> 2/3 Gateway OpenWA (chave admin)"
API_KEY="$(docker compose exec -T openwa-api cat /app/data/.api-key 2>/dev/null || true)"
if [ -z "$API_KEY" ]; then
  bad "chave admin nao encontrada (gateway subiu? 'docker compose logs openwa-api')"
else
  CODE="$(curl -s -o /dev/null -w '%{http_code}' -m 5 http://localhost:2785/api/sessions -H "X-API-Key: $API_KEY")"
  [ "$CODE" = "200" ] && ok "gateway autentica com a chave admin (HTTP 200)" \
                     || bad "gateway respondeu HTTP $CODE para a chave admin"
fi

echo "==> 3/3 Chave do LLM (chamada real)"
LLM_KEY="$(grep -E '^LLM_API_KEY=' .env 2>/dev/null | cut -d= -f2-)"
LLM_URL="$(grep -E '^LLM_BASE_URL=' .env 2>/dev/null | cut -d= -f2- || true)"
LLM_URL="${LLM_URL:-https://openrouter.ai/api}"
LLM_MODEL="$(grep -E '^LLM_MODEL=' .env 2>/dev/null | cut -d= -f2- || true)"
LLM_MODEL="${LLM_MODEL:-baidu/ernie-5.5-flash-preview:free}"
if [ -z "$LLM_KEY" ] || [[ "$LLM_KEY" == sua-* ]]; then
  bad "LLM_API_KEY ausente no .env (edite o arquivo .env no editor do Codespace)"
else
  RES="$(node -e '
    const [url,key,model]=process.argv.slice(1);
    fetch(url.replace(/\/$/,"")+"/v1/chat/completions",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},body:JSON.stringify({model,messages:[{role:"user",content:"Responda apenas: OK"}],max_tokens:10})}).then(async r=>console.log(r.status+" "+(await r.text()).slice(0,120))).catch(e=>console.log("ERR "+e.message));
  ' "$LLM_URL" "$LLM_KEY" "$LLM_MODEL")"
  case "$RES" in
    200*) ok "LLM respondeu: ${RES#200 }" ;;
    ERR*) bad "sem conexao com o LLM: ${RES#ERR }" ;;
    *)    bad "LLM recusou (HTTP ${RES%% *}): confira a chave/modelo" ;;
  esac
fi

echo ""
echo "================================"
echo " Resultado: $PASS ok / $FAIL falha"
[ "$FAIL" -eq 0 ] && echo " Tudo pronto! Falta só parear o WhatsApp no dashboard (porta 2785)."
echo "================================"
exit "$FAIL"
