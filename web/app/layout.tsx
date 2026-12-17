'use client';

import { NextIntlClientProvider } from 'next-intl';
import { ThemeProvider } from '@/components/ThemeProvider';
import { LocaleProvider } from '@/components/LocaleProvider';
import { Header } from '@/components/Header';
import { ApiStartupGate } from '@/components/ApiStartupGate';
import { AuthProvider } from '@/components/AuthProvider';
import { AuthGate } from '@/components/AuthGate';
import { SerwistProvider } from '@/components/SerwistProvider';
import { PwaInstallBanner } from '@/components/PwaInstallBanner';
import { PwaInstallProvider } from '@/components/PwaInstallProvider';
import { defaultLocale } from '@/i18n';
import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import './globals.css';

function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === '/login';
  const isPublicTrackingPage = pathname?.startsWith('/track');

  if (isLoginPage || isPublicTrackingPage) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header />
      <main className="container mx-auto px-4 py-8">
        {children}
      </main>
    </div>
  );
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [messages, setMessages] = useState<any>(null);
  const [locale, setLocaleState] = useState(defaultLocale);

  useEffect(() => {
    // Carregar mensagens baseado no locale salvo
    const savedLocale = (localStorage.getItem('locale') as typeof defaultLocale) || defaultLocale;
    const validLocale = savedLocale === 'pt-PT' || savedLocale === 'en' ? savedLocale : defaultLocale;
    setLocaleState(validLocale);
    
    // Carregar mensagens dinamicamente
    import(`../messages/${validLocale}.json`).then((mod) => {
      setMessages(mod.default);
    });
  }, []);

  if (!messages) {
    return (
      <html lang={defaultLocale} suppressHydrationWarning>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <meta name="theme-color" content="#1e3a5f" />
          <meta name="mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-capable" content="yes" />
          <meta name="apple-mobile-web-app-status-bar-style" content="default" />
          <link rel="apple-touch-icon" href="/icons/icon-192.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        </head>
        <body>
          <div className="flex items-center justify-center min-h-screen">
            <p>Carregando...</p>
          </div>
        </body>
      </html>
    );
  }

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#1e3a5f" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <link rel="apple-touch-icon" href="/icons/icon-192.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  const theme = localStorage.getItem('theme') || 
                    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
                  if (theme === 'dark') {
                    document.documentElement.classList.add('dark');
                  }
                  const locale = localStorage.getItem('locale') || 'pt-PT';
                  document.documentElement.lang = locale;
                } catch (e) {}
              })();
            `,
          }}
        />
        <SerwistProvider swUrl="/sw.js">
          <NextIntlClientProvider locale={locale} messages={messages}>
            <LocaleProvider>
              <ThemeProvider>
              <AuthProvider>
                <PwaInstallProvider>
                  <ApiStartupGate>
                    <AuthGate>
                      <AppShell>{children}</AppShell>
                      <PwaInstallBanner />
                    </AuthGate>
                  </ApiStartupGate>
                </PwaInstallProvider>
              </AuthProvider>
              </ThemeProvider>
            </LocaleProvider>
          </NextIntlClientProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
