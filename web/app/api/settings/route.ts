import { bindBody } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { getAppSettings, updateAppSettings } from '@/lib/server/application/settings/appSettings';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

const settingsBody = {
  storeName: 'string',
  storePhone: 'string',
  storeLink: 'string',
  appTitle: 'string',
  whatsAppMessageTemplate: 'string',
  shippingReadyMessageTemplate: 'string',
  welcomeMessageTemplate: 'string',
  thankYouMessageTemplate: 'string',
  deadlineMessageTemplate: 'string',
  printerType: 'string',
  labelWidthMm: 'int',
  labelHeightMm: 'int',
  debugEnabled: 'bool',
  soundNotificationsDisabled: 'bool',
} as const;

export const GET = apiRoute(async () => json(await getAppSettings(requestRepos().session)));

export const PUT = apiRoute(async (request) => {
  const body = await bindBody(request, settingsBody, 'request');
  return json(await updateAppSettings(body, requestRepos().session));
});
