import { eq } from 'drizzle-orm';
import { APP_SETTINGS_SINGLETON_ID, AppSettings, type AppSettingsUpdate } from '../../domain/appSettings';
import { clamp } from '../../domain/decimal';
import { jsonDate } from '../../domain/instant';
import { appSettings } from '../../db/schema';
import type { DbSession } from '../../infrastructure/session';

export type AppSettingsResponse = {
  storeName: string;
  storePhone: string;
  storeLink: string;
  appTitle: string;
  whatsAppMessageTemplate: string;
  shippingReadyMessageTemplate: string;
  welcomeMessageTemplate: string;
  thankYouMessageTemplate: string;
  deadlineMessageTemplate: string;
  printerType: string;
  labelWidthMm: number;
  labelHeightMm: number;
  debugEnabled: boolean;
  soundNotificationsDisabled: boolean;
  updatedAt: string;
};

export type UpdateAppSettingsRequest = {
  storeName: string;
  storePhone: string;
  storeLink: string;
  appTitle: string;
  whatsAppMessageTemplate: string;
  shippingReadyMessageTemplate: string;
  welcomeMessageTemplate: string;
  thankYouMessageTemplate: string;
  deadlineMessageTemplate: string;
  printerType: string;
  labelWidthMm: number;
  labelHeightMm: number;
  debugEnabled: boolean;
  soundNotificationsDisabled: boolean;
};

function toResponse(settings: AppSettings): AppSettingsResponse {
  const snapshot = settings.snapshot;
  return {
    storeName: snapshot.storeName,
    storePhone: snapshot.storePhone,
    storeLink: snapshot.storeLink,
    appTitle: snapshot.appTitle,
    whatsAppMessageTemplate: snapshot.whatsAppMessageTemplate,
    shippingReadyMessageTemplate: snapshot.shippingReadyMessageTemplate,
    welcomeMessageTemplate: snapshot.welcomeMessageTemplate,
    thankYouMessageTemplate: snapshot.thankYouMessageTemplate,
    deadlineMessageTemplate: snapshot.deadlineMessageTemplate,
    printerType: snapshot.printerType,
    labelWidthMm: snapshot.labelWidthMm,
    labelHeightMm: snapshot.labelHeightMm,
    debugEnabled: snapshot.debugEnabled,
    soundNotificationsDisabled: snapshot.soundNotificationsDisabled,
    updatedAt: jsonDate(snapshot.updatedAt),
  };
}

async function load(session: DbSession): Promise<AppSettings | null> {
  const [row] = await session.exec
    .select()
    .from(appSettings)
    .where(eq(appSettings.appSettingsId, APP_SETTINGS_SINGLETON_ID))
    .limit(1);
  return row ? session.trackSettings(row) : null;
}

/** Returns the stored row, or the in-memory defaults when none exists (nothing is saved). */
export async function getAppSettings(session: DbSession): Promise<AppSettingsResponse> {
  return toResponse((await load(session)) ?? AppSettings.createDefault());
}

export async function updateAppSettings(
  request: UpdateAppSettingsRequest,
  session: DbSession,
): Promise<AppSettingsResponse> {
  let settings = await load(session);
  if (settings == null) {
    settings = AppSettings.createDefault();
    session.settings.add(settings);
  }

  const values: AppSettingsUpdate = {
    storeName: request.storeName.trim(),
    storePhone: request.storePhone.trim(),
    storeLink: request.storeLink.trim(),
    appTitle: request.appTitle.trim(),
    whatsAppMessageTemplate: request.whatsAppMessageTemplate.trim(),
    shippingReadyMessageTemplate: request.shippingReadyMessageTemplate.trim(),
    welcomeMessageTemplate: request.welcomeMessageTemplate.trim(),
    thankYouMessageTemplate: request.thankYouMessageTemplate.trim(),
    deadlineMessageTemplate: request.deadlineMessageTemplate.trim(),
    printerType: request.printerType.toLowerCase() === 'a4' ? 'a4' : 'label',
    labelWidthMm: clamp(request.labelWidthMm, 10, 200),
    labelHeightMm: clamp(request.labelHeightMm, 10, 200),
    debugEnabled: request.debugEnabled,
    soundNotificationsDisabled: request.soundNotificationsDisabled,
  };
  settings.update(values);
  await session.saveChanges();
  return toResponse(settings);
}
