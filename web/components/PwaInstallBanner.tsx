'use client';

import { useTranslations } from 'next-intl';
import { usePwaInstall } from '@/hooks/usePwaInstall';

export function PwaInstallBanner() {
  const t = useTranslations('pwa');
  const { showBanner, canNativePrompt, install, dismissBanner } = usePwaInstall();

  if (!showBanner) {
    return null;
  }

  return (
    <div
      className="fixed bottom-0 inset-x-0 z-50 border-t bg-card shadow-lg safe-area-pb"
      role="region"
      aria-label={t('installTitle')}
    >
      <div className="container mx-auto px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-medium text-sm">{t('installTitle')}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {canNativePrompt ? t('installDescription') : t('manualHint')}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {canNativePrompt && (
            <button
              type="button"
              onClick={() => void install()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-primary text-primary-foreground hover:opacity-90"
            >
              {t('installButton')}
            </button>
          )}
          <button
            type="button"
            onClick={dismissBanner}
            className="px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
          >
            {t('dismiss')}
          </button>
        </div>
      </div>
    </div>
  );
}