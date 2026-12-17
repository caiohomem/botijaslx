import type { MetadataRoute } from 'next';

function manifestUrl(): string | undefined {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
  if (!base) {
    return undefined;
  }
  return `${base}/manifest.webmanifest`;
}

export default function manifest(): MetadataRoute.Manifest {
  const relatedManifestUrl = manifestUrl();

  return {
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
    ...(relatedManifestUrl
      ? {
          related_applications: [
            {
              platform: 'webapp',
              url: relatedManifestUrl,
            },
          ],
        }
      : {}),
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512-maskable.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}