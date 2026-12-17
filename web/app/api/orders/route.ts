import { bindBody } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { createOrder } from '@/lib/server/application/orders/actions';
import { apiRoute, created, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request) => {
  const body = await bindBody(
    request,
    { customerId: 'guid', fulfillmentMethod: 'string?', refillPaid: 'bool', shippingPaid: 'bool' },
    'command',
  );
  const repos = requestRepos();
  const result = await createOrder(
    {
      customerId: body.customerId,
      fulfillmentMethod: body.fulfillmentMethod ?? 'Pickup',
      refillPaid: body.refillPaid,
      shippingPaid: body.shippingPaid,
    },
    repos,
  );
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return created(result.value, `${new URL(request.url).origin}/api/Orders/${result.value.orderId}`);
});
