'use client';

import { useEffect } from 'react';

export function SerwistProvider({
  swUrl,
  children,
}: {
  swUrl: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      return;
    }
    if (!('serviceWorker' in navigator)) {
      return;
    }

    navigator.serviceWorker.register(swUrl, { scope: '/' }).catch((err) => {
      console.error('Service worker registration failed:', err);
    });
  }, [swUrl]);

  return <>{children}</>;
}