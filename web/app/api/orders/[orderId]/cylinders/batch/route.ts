import { bindBody, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { addCylindersBatch } from '@/lib/server/application/orders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request, context: { params: { orderId: string } }) => {
  const orderId = routeGuid('orderId', context.params.orderId);
  const body = await bindBody(request, { quantity: 'int' }, 'command');
  const result = await addCylindersBatch({ orderId, quantity: body.quantity }, requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json({ cylinders: result.value });
});
