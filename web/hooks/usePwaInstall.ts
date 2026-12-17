export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export { isStandaloneDisplayMode } from '@/lib/pwa-installed';

export { usePwaInstallContext as usePwaInstall } from '@/components/PwaInstallProvider';