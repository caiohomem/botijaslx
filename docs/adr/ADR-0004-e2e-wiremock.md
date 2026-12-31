# ADR-0004: WireMock nos testes E2E

## Estado

Aceite — WireMock **não** integrado na pipeline E2E (2025-12-31).

## Contexto

Os E2E Playwright exercem o Next.js com API interna e Postgres Neon dev. Foi pedido WireMock apenas para dependências HTTP **externas**, não para substituir `/api` nem a base de dados.

## Decisão

Não correr WireMock (sidecar Docker) no GitHub Actions nem localmente para esta suite.

Motivos:

- O cliente (`web/lib/api.ts`) com `NEXT_PUBLIC_USE_INTERNAL_API=true` fala só com `/api` no mesmo host.
- Fluxos assertados (enchimento, intake, fila, recolha, entrega-smoke, health) não chamam Render, .NET, nem APIs de terceiros de forma necessária ao resultado.
- WhatsApp é `window.open` no browser; os testes de entrega em pickup não validam o link externo.

## Consequências

- CI mais simples (sem serviço WireMock).
- Se no futuro houver integração obrigatória com HTTP externo (ex.: webhooks, SignalR remoto), adicionar contentor WireMock **só** nesse job e mappings em `web/e2e/wiremock/`.

## Alternativas consideradas

- Sidecar WireMock com stub vazio — rejeitado por não acrescentar valor hoje.
- Mockar `/api` via WireMock — explicitamente excluído pelo requisito de negócio.