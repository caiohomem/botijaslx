# Testes E2E (Playwright)

Testes de ponta a ponta no frontend Next.js (`web/`), contra a **API interna** (`app/api/**`) e **Postgres Neon dev**. Não usam produção (Render/Vercel prod) nem a API .NET.

## Stack

| Variável | Descrição |
|---|---|
| `INTERNAL_API_ENABLED` | `true` — activa route handlers |
| `DATABASE_URL` / `E2E_DATABASE_URL` | Connection string **pooler** da branch dev Neon |
| `API_KEY` / `E2E_API_KEY` | Chave `X-Api-Key` (ex.: `oficina`) |
| `NEXT_PUBLIC_USE_INTERNAL_API` | `true` — browser chama `/api` no mesmo origin |
| `NEXT_PUBLIC_API_KEY` | Igual a `API_KEY` no browser |

Template: `web/env.preview.example`. Acordar a branch dev: `npm run neon:wake-dev` (em `web/`).

## Correr localmente

```bash
cd web
cp env.preview.example .env.local   # preencher password fora do git
npm ci
npm run build
export E2E_DATABASE_URL='postgresql://…pooler…/neondb?sslmode=require'
export E2E_API_KEY='oficina'
export NEXT_PUBLIC_USE_INTERNAL_API=true
export NEXT_PUBLIC_API_KEY="$E2E_API_KEY"
npx playwright install chromium
npm run test:e2e
```

Em desenvolvimento, o `playwright.config.ts` usa `next dev` (sem CI); em CI usa `next start` após `npm run build`.

## Dados de teste

Cada spec cria clientes/pedidos com nomes `E2E …` e telefones únicos via API. No fim faz cleanup best-effort (`disposeSeededIntake`) — entregar botijas e cancelar quando possível. **Não** se faz `TRUNCATE` na Neon dev partilhada.

## WireMock

Não é usado: os E2E não dependem de HTTP externo mockável (WhatsApp abre `window.open` apenas nos testes de pickup; não é assertado). Ver [ADR-0004](adr/ADR-0004-e2e-wiremock.md).

## CI

Workflow `.github/workflows/e2e.yml` em push/PR para `master` (caminhos `web/**`). Secrets no GitHub:

- **`E2E_DATABASE_URL`** — pooler da branch **dev** do projeto Neon `botijaslx` (`ep-patient-brook-agt4u48z-pooler.c-2.eu-central-1.aws.neon.tech`)
- **`E2E_API_KEY`** — mesma chave que `API_KEY` na API

## Cenários (specs)

| Ficheiro | Prioridade | O que valida |
|---|---|---|
| `health.spec.ts` | Alta | `GET /api/health` → `{ status: 'ok' }` |
| `filling-on-queue-scan.spec.ts` | Alta | Scan na fila marca cheia + mensagem pt-PT |
| `filling-off-queue-already-marked.spec.ts` | Alta | Segunda leitura off-queue após `ReadyForPickup` → estado Pronta e fila Out |
| `intake-open-queue.spec.ts` | Alta | Intake deixa pedido `Open` na fila (API) |
| `filling-queue-fulfillment-badges.spec.ts` | Alta | Badges Recolha vs Envio na fila de enchimento |
| `pickup-deliver-smoke.spec.ts` | Média | Entrega UI em Recolha |
| `pickup-filter-shipping.spec.ts` | Média | Filtros Recolha/Envio na página Out |
| `delivery-smoke.spec.ts` | Média | Página In carrega pesquisa de cliente |
| `auth-shell.spec.ts` | Alta | Login inválido, redirect sem sessão, navegação In/Enchimento/Out, logout, `/business` só admin |
| `delivery-intake-ui.spec.ts` | Alta | Criar cliente e fechar intake na UI (sem impressora), histórico/botijas, não encontrado, telefone duplicado |
| `filling-ui.spec.ts` | Alta | Botão Marcar como Cheia, reportar problema, scan desconhecido (código inexistente), enchimento parcial, último cilindro completa o pedido |
| `pickup-shipping.spec.ts` | Alta | Pesquisa de recolha pronta, marcar envio na UI, pedido entregue sai da lista |
| `pages-smoke.spec.ts` | Média | `/clientes`, cancelar pedido na UI, `/dashboard`, `/settings`, `/track` público |
| `api-business-rules.spec.ts` | Alta | Health público, 401 sem chave, cancelar, entregar último, fila só Received+Open, problema fora da fila, telefone duplicado, pesquisa de prontos |

Câmara QR, impressora física e `window.open` do WhatsApp não são exercitados. Gravar `/settings` também não: a Neon dev é partilhada.

Assertões usam `data-testid` onde útil e strings de `messages/pt-PT.json`.