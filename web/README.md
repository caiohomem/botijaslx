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
