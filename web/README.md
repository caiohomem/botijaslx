# Botijas CO₂ - Frontend

Frontend Next.js com suporte a internacionalização (PT-PT e EN) e tema claro/escuro.

## Funcionalidades

- 🌍 Internacionalização: Português (PT-PT) e Inglês
- 🌓 Tema claro e escuro com persistência
- 📱 Interface responsiva
- 📲 **PWA instalável** no Android (e outros browsers compatíveis)
- ⚡ Next.js App Router

## PWA (Android)

Em produção (HTTPS), o app cumpre os requisitos para instalação na grelha de apps:

- Manifest em `/manifest.webmanifest`
- Service worker em `/sw.js` (gerado no `npm run build`)
- Ícones em `public/icons/`

**Instalar no telemóvel:** abra o site no Chrome, use o menu (⋮) → *Instalar aplicação* ou *Adicionar ao ecrã inicial*.

Para regenerar ícones: `npm run generate-pwa-icons`.

O manifest é servido por `app/manifest.webmanifest/route.ts` e indica o próprio URL absoluto em `related_applications`, para o Chrome Android saber se a app está instalada (e voltar a mostrar o banner depois de desinstalar). O URL vem do pedido; `NEXT_PUBLIC_SITE_URL` só é preciso se o proxy não enviar `Host`/`X-Forwarded-Host` correctos.

## API interna (migração do .NET, em curso)

A API está a ser portada para route handlers do Next.js em `app/api/**`, com Drizzle em `lib/server/**`. Enquanto a migração decorre, produção continua a usar a API .NET no Render.

As rotas novas só respondem quando **as duas** variáveis estão definidas; caso contrário devolvem `503`:

| Variável | Preview (Vercel) | Production (Vercel) |
|---|---|---|
| `INTERNAL_API_ENABLED` | `true` | não definir até à troca |
| `DATABASE_URL` | branch dev Neon, pooler `ep-dark-block-ageb8xrf-pooler.c-2.eu-central-1.aws.neon.tech` | não definir até à troca |
| `API_KEY` | igual à do Render | não definir até à troca |
| `NEXT_PUBLIC_USE_INTERNAL_API` | `true` (browser chama `/api` no mesmo origin) | não definir (Render) |

O schema em `lib/server/db/schema.ts` é gerado com `npm run db:pull` a partir de um banco com as migrations do EF Core aplicadas. As migrations do EF continuam a ser a fonte de verdade: nunca correr `drizzle-kit push` nem `migrate`.

Testes: `npm test`. Os testes dos repositórios correm contra um Postgres local com as migrations do EF aplicadas (apagam todas as tabelas, por isso só aceitam `localhost`): `npm run test:db`, ou `TEST_DATABASE_URL=postgres://… npm test` para outro banco local.

Comparar as duas APIs em HTTP, na mesma base local (também a apaga): `npm run compare:apis`, com a API .NET em `COMPARE_A` (por omissão `http://localhost:5001`) e o Next em `COMPARE_B` (por omissão `http://localhost:3010`). O health do .NET é `/health` e o do Next é `/api/health`.

### Neon dev branch (Preview / API interna)

- **Host pooler:** `ep-dark-block-ageb8xrf-pooler.c-2.eu-central-1.aws.neon.tech`, base `neondb`, role `neondb_owner`.
- Template local: copiar `env.preview.example` → `.env.local` e preencher a password na `DATABASE_URL`.
- Acordar branch arquivada: `npm run neon:wake-dev` (com `DATABASE_URL` definida).
- **Vercel → Preview:** actualizar `DATABASE_URL` para a mesma connection string (pooler); manter `INTERNAL_API_ENABLED=true`, `API_KEY`, `NEXT_PUBLIC_USE_INTERNAL_API=true`.

## Desenvolvimento

```bash
npm install
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000)

### Configuração da API

Crie um arquivo `.env.local` na pasta `web/`:

```bash
NEXT_PUBLIC_API_URL=http://localhost:5001
```

Certifique-se de que o backend está rodando na porta configurada.

## Estrutura

- `/app/[locale]` - Rotas com suporte a locale
- `/components` - Componentes reutilizáveis
- `/messages` - Traduções (pt-PT.json e en.json)
- `/i18n.ts` - Configuração de i18n
