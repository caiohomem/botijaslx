import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

function siteOrigin(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
  if (configured) {
    return configured;
  }
  const host =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? request.nextUrl.host;
  const proto =
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ??
    request.nextUrl.protocol.replace(':', '');
  return `${proto}://${host}`;
}

export function GET(request: NextRequest) {
  const manifest = {
    name: 'Botijas CO₂',
    short_name: 'Botijas',
    description: 'Gestão de enchimento e entrega de botijas CO₂',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#1e3a5f',
    lang: 'pt-PT',
    prefer_related_applications: false,
    // getInstalledRelatedApps() only reports this PWA when it lists its own absolute manifest URL.
    related_applications: [
      {
        platform: 'webapp',
        url: `${siteOrigin(request)}/manifest.webmanifest`,
      },
    ],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/icon-512-maskable.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };

  return new Response(JSON.stringify(manifest), {
    headers: {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
