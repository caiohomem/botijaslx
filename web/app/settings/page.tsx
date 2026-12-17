'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { AppSettings } from '@/lib/api';
import { DEFAULT_APP_SETTINGS, saveAppSettings, loadAppSettings } from '@/lib/settings';
import { PwaInstallPanel } from '@/components/PwaInstallPanel';

export default function SettingsPage() {
  const t = useTranslations();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadAppSettings(true)
      .then((loadedSettings) => setSettings({ ...DEFAULT_APP_SETTINGS, ...loadedSettings }))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    const savedSettings = await saveAppSettings(settings);
    setSettings({ ...DEFAULT_APP_SETTINGS, ...savedSettings });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-2xl font-bold">{t('settings.title')}</h1>

      <PwaInstallPanel />

      {loading && (
        <div className="p-3 border rounded-lg text-sm text-muted-foreground">
          {t('common.loading')}
        </div>
      )}

      {saved && (
        <div className="p-3 bg-green-500/10 text-green-600 dark:text-green-400 rounded-lg">
          {t('settings.saved')}
        </div>
      )}

      {/* Store Info */}
      <div className="p-4 border rounded-lg space-y-4">
        <h2 className="font-semibold">{t('settings.storeInfo')}</h2>
        
        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.appTitle')}</label>
          <input
            type="text"
            value={settings.appTitle}
            onChange={(e) => setSettings({ ...settings, appTitle: e.target.value })}
            placeholder={t('common.appName')}
            className="w-full px-3 py-2 border rounded-lg bg-background"
          />
          <p className="text-xs text-muted-foreground">
            {t('settings.appTitleHelp')}
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.storeName')}</label>
          <input
            type="text"
            value={settings.storeName}
            onChange={(e) => setSettings({ ...settings, storeName: e.target.value })}
            className="w-full px-3 py-2 border rounded-lg bg-background"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.storePhone')}</label>
          <input
            type="text"
            value={settings.storePhone}
            onChange={(e) => setSettings({ ...settings, storePhone: e.target.value })}
            placeholder="+351..."
            className="w-full px-3 py-2 border rounded-lg bg-background"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.storeLink')}</label>
          <input
            type="url"
            value={settings.storeLink}
            onChange={(e) => setSettings({ ...settings, storeLink: e.target.value })}
            placeholder="https://..."
            className="w-full px-3 py-2 border rounded-lg bg-background"
          />
        </div>
      </div>

      {/* WhatsApp */}
      <div className="p-4 border rounded-lg space-y-4">
        <h2 className="font-semibold">{t('settings.whatsappSettings')}</h2>
        
        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.welcomeMessageTemplate')}</label>
          <textarea
            value={settings.welcomeMessageTemplate}
            onChange={(e) => setSettings({ ...settings, welcomeMessageTemplate: e.target.value })}
            className="w-full px-3 py-2 border rounded-lg bg-background h-24 resize-none"
          />
          <p className="text-xs text-muted-foreground">
            {t('settings.welcomeTemplateHelp')}
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.messageTemplate')}</label>
          <textarea
            value={settings.whatsAppMessageTemplate}
            onChange={(e) => setSettings({ ...settings, whatsAppMessageTemplate: e.target.value })}
            className="w-full px-3 py-2 border rounded-lg bg-background h-24 resize-none"
          />
          <p className="text-xs text-muted-foreground">
            {t('settings.templateHelp')}
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.shippingMessageTemplate')}</label>
          <textarea
            value={settings.shippingReadyMessageTemplate}
            onChange={(e) => setSettings({ ...settings, shippingReadyMessageTemplate: e.target.value })}
            className="w-full px-3 py-2 border rounded-lg bg-background h-24 resize-none"
          />
          <p className="text-xs text-muted-foreground">
            {t('settings.shippingTemplateHelp')}
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.thankYouMessageTemplate')}</label>
          <textarea
            value={settings.thankYouMessageTemplate}
            onChange={(e) => setSettings({ ...settings, thankYouMessageTemplate: e.target.value })}
            className="w-full px-3 py-2 border rounded-lg bg-background h-24 resize-none"
          />
          <p className="text-xs text-muted-foreground">
            {t('settings.thankYouTemplateHelp')}
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.deadlineMessageTemplate')}</label>
          <textarea
            value={settings.deadlineMessageTemplate}
            onChange={(e) => setSettings({ ...settings, deadlineMessageTemplate: e.target.value })}
            className="w-full px-3 py-2 border rounded-lg bg-background h-24 resize-none"
          />
          <p className="text-xs text-muted-foreground">
            {t('settings.deadlineTemplateHelp')}
          </p>
        </div>
      </div>

      {/* Labels & Printer */}
      <div className="p-4 border rounded-lg space-y-4">
        <h2 className="font-semibold">{t('settings.labelSettings')}</h2>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.printerType')}</label>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="printerType"
                value="label"
                checked={settings.printerType === 'label'}
                onChange={() => setSettings({ ...settings, printerType: 'label' })}
              />
              <span className="text-sm">{t('settings.printerLabel')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="printerType"
                value="a4"
                checked={settings.printerType === 'a4'}
                onChange={() => setSettings({ ...settings, printerType: 'a4' })}
              />
              <span className="text-sm">{t('settings.printerA4')}</span>
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('settings.printerTypeHelp')}
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">{t('settings.labelSize')}</label>
          <div className="flex gap-2 items-center">
            <input
              type="number"
              min="10"
              max="200"
              value={settings.labelWidthMm}
              onChange={(e) => setSettings({ ...settings, labelWidthMm: Math.max(10, parseInt(e.target.value) || 50) })}
              className="w-20 px-3 py-2 border rounded-lg bg-background text-center"
            />
            <span className="text-sm text-muted-foreground">x</span>
            <input
              type="number"
              min="10"
              max="200"
              value={settings.labelHeightMm}
              onChange={(e) => setSettings({ ...settings, labelHeightMm: Math.max(10, parseInt(e.target.value) || 75) })}
              className="w-20 px-3 py-2 border rounded-lg bg-background text-center"
            />
            <span className="text-sm text-muted-foreground">mm</span>
          </div>
        </div>

        <div className="space-y-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.debugEnabled}
              onChange={(e) => setSettings({ ...settings, debugEnabled: e.target.checked })}
            />
            <span className="text-sm font-medium">{t('settings.debugEnabled')}</span>
          </label>
          <p className="text-xs text-muted-foreground">
            {t('settings.debugEnabledHelp')}
          </p>
        </div>

      </div>

      {/* Actions */}
      <div className="flex gap-3">
        <button
          onClick={handleSave}
          className="flex-1 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:opacity-90"
        >
          {t('settings.save')}
        </button>
      </div>
    </div>
  );
}
