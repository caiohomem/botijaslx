const INSTALLED_KEY = 'pwa-app-installed';

// Android needs a moment to finish installing the app, and during that window
// getInstalledRelatedApps() can still return an empty list.
const INSTALL_GRACE_MS = 5 * 60 * 1000;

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

function readInstalledMark(): number | null {
  try {
    const raw = localStorage.getItem(INSTALLED_KEY);
    if (!raw) {
      return null;
    }
    const at = Number(raw);
    return Number.isFinite(at) && at > 1 ? at : 0;
  } catch {
    return null;
  }
}

export function markPwaInstalled(): void {
  try {
    localStorage.setItem(INSTALLED_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export function clearPwaInstalledMark(): boolean {
  const hadMark = readInstalledMark() !== null;
  try {
    localStorage.removeItem(INSTALLED_KEY);
  } catch {
    // ignore
  }
  return hadMark;
}

async function getInstalledRelatedApps(): Promise<unknown[] | null> {
  if (
    typeof navigator === 'undefined' ||
    !('getInstalledRelatedApps' in navigator)
  ) {
    return null;
  }
  try {
    return await (
      navigator as Navigator & {
        getInstalledRelatedApps: () => Promise<unknown[]>;
      }
    ).getInstalledRelatedApps();
  } catch {
    return null;
  }
}

export type PwaInstallDetection = {
  installed: boolean;
  /** The app was marked installed earlier and is now gone. */
  uninstalled: boolean;
};

export async function detectPwaInstalled(): Promise<PwaInstallDetection> {
  if (isStandaloneDisplayMode()) {
    markPwaInstalled();
    return { installed: true, uninstalled: false };
  }

  const markedAt = readInstalledMark();
  const relatedApps = await getInstalledRelatedApps();

  if (relatedApps === null) {
    return { installed: markedAt !== null, uninstalled: false };
  }

  if (relatedApps.length > 0) {
    if (markedAt === null) {
      markPwaInstalled();
    }
    return { installed: true, uninstalled: false };
  }

  if (markedAt !== null && Date.now() - markedAt < INSTALL_GRACE_MS) {
    return { installed: true, uninstalled: false };
  }

  return { installed: false, uninstalled: clearPwaInstalledMark() };
}
