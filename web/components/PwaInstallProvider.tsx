'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { BeforeInstallPromptEvent } from '@/hooks/usePwaInstall';
import {
  clearPwaInstalledMark,
  detectPwaInstalled,
  isStandaloneDisplayMode,
  markPwaInstalled,
} from '@/lib/pwa-installed';

const DISMISS_KEY = 'pwa-install-banner-dismissed';

function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

type PwaInstallContextValue = {
  install: () => Promise<boolean>;
  dismissBanner: () => void;
  canNativePrompt: boolean;
  showBanner: boolean;
  installed: boolean;
  ready: boolean;
};

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

export function PwaInstallProvider({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(true);
  const [dismissed, setDismissed] = useState(true);
  const [ready, setReady] = useState(false);

  const applyInstalledState = useCallback(async () => {
    const { installed: isInstalled, uninstalled } = await detectPwaInstalled();
    if (uninstalled) {
      sessionStorage.removeItem(DISMISS_KEY);
    }
    setInstalled(isInstalled);
    if (isInstalled) {
      setDismissed(true);
    } else {
      setDismissed(sessionStorage.getItem(DISMISS_KEY) === '1');
    }
    setReady(true);
  }, []);

  useEffect(() => {
    void applyInstalledState();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      if (clearPwaInstalledMark()) {
        sessionStorage.removeItem(DISMISS_KEY);
      }
      setInstalled(false);
      setDismissed(sessionStorage.getItem(DISMISS_KEY) === '1');
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setDeferredPrompt(null);
      markPwaInstalled();
      setInstalled(true);
      setDismissed(true);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void applyInstalledState();
      }
    };

    const onPageShow = () => {
      void applyInstalledState();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);

    const mediaQueries = ['standalone', 'fullscreen', 'minimal-ui'].map((mode) =>
      window.matchMedia(`(display-mode: ${mode})`),
    );
    const onDisplayModeChange = () => {
      if (isStandaloneDisplayMode()) {
        markPwaInstalled();
        setInstalled(true);
        setDismissed(true);
      }
    };
    mediaQueries.forEach((mq) => mq.addEventListener('change', onDisplayModeChange));

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
      mediaQueries.forEach((mq) =>
        mq.removeEventListener('change', onDisplayModeChange),
      );
    };
  }, [applyInstalledState]);

  const install = useCallback(async () => {
    if (!deferredPrompt) {
      return false;
    }
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (outcome === 'accepted') {
      markPwaInstalled();
      setInstalled(true);
      setDismissed(true);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const dismissBanner = useCallback(() => {
    sessionStorage.setItem(DISMISS_KEY, '1');
    setDismissed(true);
  }, []);

  const showBanner =
    ready && !installed && !dismissed && (isMobileBrowser() || !!deferredPrompt);

  const value = useMemo(
    () => ({
      install,
      dismissBanner,
      canNativePrompt: !!deferredPrompt,
      showBanner,
      installed,
      ready,
    }),
    [install, dismissBanner, deferredPrompt, showBanner, installed, ready],
  );

  return (
    <PwaInstallContext.Provider value={value}>{children}</PwaInstallContext.Provider>
  );
}

export function usePwaInstallContext(): PwaInstallContextValue {
  const ctx = useContext(PwaInstallContext);
  if (!ctx) {
    throw new Error('usePwaInstallContext must be used within PwaInstallProvider');
  }
  return ctx;
}