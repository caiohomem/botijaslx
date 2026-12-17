const INSTALLED_KEY = 'pwa-app-installed';

const STANDALONE_DISPLAY_MODES = ['standalone', 'fullscreen', 'minimal-ui'] as const;

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  ) {
    return true;
  }
  return STANDALONE_DISPLAY_MODES.some((mode) =>
    window.matchMedia(`(display-mode: ${mode})`).matches,
  );
}

export function markPwaInstalled(): void {
  try {
    localStorage.setItem(INSTALLED_KEY, '1');
  } catch {
    // ignore
  }
}

export function clearPwaInstalledMark(): void {
  try {
    localStorage.removeItem(INSTALLED_KEY);
  } catch {
    // ignore
  }
}

async function hasInstalledRelatedApps(): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !('getInstalledRelatedApps' in navigator)
  ) {
    return false;
  }
  try {
    const apps = await (
      navigator as Navigator & {
        getInstalledRelatedApps: () => Promise<{ platform: string }[]>;
      }
    ).getInstalledRelatedApps();
    return apps.length > 0;
  } catch {
    return false;
  }
}

/** True when the PWA is already installed (launcher or same device). */
export async function detectPwaInstalled(): Promise<boolean> {
  if (isStandaloneDisplayMode()) {
    markPwaInstalled();
    return true;
  }

  const related = await hasInstalledRelatedApps();
  if (related) {
    markPwaInstalled();
    return true;
  }

  try {
    return localStorage.getItem(INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
}