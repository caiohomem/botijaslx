# Neon + Cursor Agent

Setup follows [Neon agent setup](https://neon.com/prompts/agent-setup.md).

## CLI (Cloud Agent / dev VM)

```bash
export PATH="$HOME/.local/bin:$PATH"   # npm global prefix
npm install -g neon@latest
neon --version
```

## Auth

**Cursor desktop:** `neon login` (browser).

**Cloud Agents** (no browser on `127.0.0.1` callback): create an API key at  
https://console.neon.tech/app/settings/api-keys and store it as **`NEON_API_KEY`** in the  
Cloud Agent / environment secrets (never commit, never paste in chat). Then:

```bash
export PATH="$HOME/.local/bin:$PATH"
echo "$NEON_API_KEY" | neon profile create DEFAULT --api-key -
neon profile list
```

## Plugin (skills + MCP)

```bash
neon plugins --agent cursor -y
```

Or:

```bash
neon skills -y --global --agent cursor
neon mcp -y --agent cursor
```

This repo includes `.cursor/mcp.json` pointing at `https://mcp.neon.tech/mcp`.  
After install, **restart the agent** so MCP OAuth can complete (Neon console prompt).

Skills: `neon`, `neon-postgres`, `neon-auth`, `neon-realtime`, etc.

## This project

- **Production Postgres:** Neon project `bolsa-cerveja` (`sweet-butterfly-00812459`), region Frankfurt.
- **Preview dev branch pooler:** `ep-dark-block-ageb8xrf-pooler.c-2.eu-central-1.aws.neon.tech` — see `web/env.preview.example`.
- Wake archived branch: `cd web && npm run neon:wake-dev` (requires `DATABASE_URL`).