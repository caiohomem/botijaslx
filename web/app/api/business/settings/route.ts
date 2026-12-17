import { bindBody } from '@/lib/server/api/binding';
import { getBusinessFinanceSettings, updateBusinessFinanceSettings } from '@/lib/server/application/business/financeSettings';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async () => json(await getBusinessFinanceSettings()));

export const PUT = apiRoute(async (request) => {
  const body = await bindBody(
    request,
    {
      refillPriceEur: 'decimal',
      sourceCylinderCostEur: 'decimal',
      sourceCylinderGasKg: 'decimal',
      consumerCylinderGasG: 'decimal',
    },
    'request',
  );
  return json(await updateBusinessFinanceSettings(body));
});
