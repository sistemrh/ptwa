# Agente de IA para WhatsApp — OpenWA + OpenRouter

Arquitetura:

```
WhatsApp ⇄ [OpenWA (ghcr.io/rmyndharis/openwa)] ⇄ webhook ⇄ [este agente] ⇄ [OpenRouter]
```

O agente recebe `message.received` do OpenWA, gera a resposta com um modelo do
OpenRouter (400+ modelos, formato OpenAI, com opções gratuitas `:free`) e envia
de volta pela REST API do OpenWA. Qualquer API compatível com OpenAI funciona
via `LLM_BASE_URL`/`LLM_MODEL`.

## Como usar

```bash
./setup.sh              # cria o .env e pede a LLM_API_KEY
nano .env               # preencha LLM_API_KEY (chave sk-or-v1- do OpenRouter)
./setup.sh              # sobe tudo, extrai a chave do OpenWA e orienta o resto
```

Ou manualmente:

```bash
cp .env.example .env      # preencha as duas chaves

docker compose up -d

# pegue a chave de admin gerada pelo OpenWA no primeiro boot
docker exec $(docker ps -qf name=openwa-api) cat /app/data/.api-key
```

1. Abra `http://localhost:2785`, escaneie o QR e conecte um número dedicado.
2. Cadastre o webhook apontando para o agente:

```bash
curl -X POST http://localhost:2785/api/sessions/{sessionId}/webhooks \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $OPENWA_API_KEY" \
  -d '{
    "url": "http://agent:8090/webhook",
    "events": ["message.received"],
    "secret": "valor-de-OPENWA_WEBHOOK_SECRET"
  }'
```

3. Envie uma mensagem para o número conectado — o agente responde.

## Teste rápido (sem WhatsApp pareado)

```bash
bash scripts/test.sh     # valida agente + gateway + chave do LLM em ~10s
```

## Limites de escopo

- `AGENT_CHATS`: allowlist de chats (grupos/contatos) que o agente pode atender.
- `AGENT_SESSIONS`: allowlist de sessões.
- `AGENT_SYSTEM_PROMPT`: personalize o comportamento do assistente.

## App Android (APK)

O workflow **Android APK** (`.github/workflows/android.yml`) gera automaticamente
um app-cliente que abre o dashboard do gateway no WebView do Android. Baixe o
`app-debug.apk` em **Actions → Android APK → artifacts → ptwa-debug-apk**.

No primeiro uso, digite a URL do gateway (ex.: `http://192.168.0.10:2785`).
O APK é de teste (assinatura debug, sem Play Store). O gateway precisa estar
hospedado em algum endereço que o celular alcance.

## Alternativa: agente via MCP (Claude Code, Cursor)

O OpenWA expõe ferramentas MCP em `POST /mcp`. Para deixar um cliente MCP
(e.g. Claude Code) operar o WhatsApp diretamente, ative `MCP_ENABLED=true`
no serviço `openwa-api` e use este `.mcp.json`:

```json
{
  "mcpServers": {
    "openwa": {
      "type": "http",
      "url": "http://localhost:2785/mcp",
      "headers": { "X-API-Key": "SUA_CHAVE" }
    }
  }
}
```

Prefira uma chave **operador com escopo de sessão/chat** em vez da chave admin.

## Aviso

Cliente não oficial: use um número dedicado, aqueça o número antes de
automatizar e evite disparo em massa. Para uso comercial regulado, use a
API oficial WhatsApp Cloud da Meta.
