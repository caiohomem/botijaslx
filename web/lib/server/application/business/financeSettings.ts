import { eq } from 'drizzle-orm';
import { getDb } from '../../db';
import { appSettings } from '../../db/schema';
import { APP_SETTINGS_SINGLETON_ID, AppSettings } from '../../domain/appSettings';
import { appSettingsFromRow } from '../../infrastructure/mappers';
import { DbSession } from '../../infrastructure/session';

export type BusinessFinanceSettings = {
  refillPriceEur: number;
  sourceCylinderCostEur: number;
  sourceCylinderGasKg: number;
  consumerCylinderGasG: number;
  fillsPerSourceCylinder: number;
  gasCostPerFillEur: number;
};

function toResponse(settings: AppSettings): BusinessFinanceSettings {
  const snapshot = settings.snapshot;
  return {
    refillPriceEur: snapshot.refillPriceEur,
    sourceCylinderCostEur: snapshot.sourceCylinderCostEur,
    sourceCylinderGasKg: snapshot.sourceCylinderGasKg,
    consumerCylinderGasG: snapshot.consumerCylinderGasG,
    fillsPerSourceCylinder: settings.fillsPerSourceCylinder,
    gasCostPerFillEur: settings.gasCostPerFillEur,
  };
}

async function load(): Promise<AppSettings | null> {
  const [row] = await getDb().select().from(appSettings).where(eq(appSettings.appSettingsId, APP_SETTINGS_SINGLETON_ID)).limit(1);
  return row ? appSettingsFromRow(row) : null;
}

export async function getBusinessFinanceSettings(): Promise<BusinessFinanceSettings> {
  return toResponse((await load()) ?? AppSettings.createDefault());
}

export async function updateBusinessFinanceSettings(values: {
  refillPriceEur: number;
  sourceCylinderCostEur: number;
  sourceCylinderGasKg: number;
  consumerCylinderGasG: number;
}): Promise<BusinessFinanceSettings> {
  const session = new DbSession(getDb());
  const [row] = await session.exec
    .select()
    .from(appSettings)
    .where(eq(appSettings.appSettingsId, APP_SETTINGS_SINGLETON_ID))
    .limit(1);
  const settings = row ? session.trackSettings(row) : AppSettings.createDefault();
  if (row == null) {
    session.settings.add(settings);
  }
  settings.updateBusinessFinance(
    values.refillPriceEur,
    values.sourceCylinderCostEur,
    values.sourceCylinderGasKg,
    values.consumerCylinderGasG,
  );
  await session.saveChanges();
  return toResponse(settings);
}
