import { bindBody } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { closeIntake } from '@/lib/server/application/orders/closeIntake';
import { jsonDate } from '@/lib/server/domain/instant';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request) => {
  const body = await bindBody(
    request,
    {
      customerId: 'guid',
      fulfillmentMethod: 'string?',
      refillPaid: 'bool',
      shippingPaid: 'bool',
      existingCylinderIds: 'guid[]?',
      newCylinderCount: 'int',
    },
    'command',
  );
  const result = await closeIntake(
    {
      customerId: body.customerId,
      fulfillmentMethod: body.fulfillmentMethod ?? 'Pickup',
      refillPaid: body.refillPaid,
      shippingPaid: body.shippingPaid,
      existingCylinderIds: body.existingCylinderIds,
      newCylinderCount: body.newCylinderCount,
    },
    requestRepos(),
  );
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json({ ...result.value, createdAt: jsonDate(result.value.createdAt) });
});
