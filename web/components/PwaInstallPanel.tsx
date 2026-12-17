'use client';

import { useTranslations } from 'next-intl';
import { usePwaInstall } from '@/hooks/usePwaInstall';

export function PwaInstallPanel() {
  const t = useTranslations('pwa');
  const { ready, installed, canNativePrompt, install } = usePwaInstall();

  if (!ready || installed) {
    return null;
  }

  return (
    <div className="p-4 border rounded-lg space-y-3">
      <h2 className="font-semibold">{t('installTitle')}</h2>
      <p className="text-sm text-muted-foreground">
        {canNativePrompt ? t('installDescription') : t('manualHint')}
      </p>
      {canNativePrompt && (
        <button
          type="button"
          onClick={() => void install()}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-primary text-primary-foreground hover:opacity-90"
        >
          {t('installButton')}
        </button>
      )}
    </div>
  );
}