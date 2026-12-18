import { bindBody, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { addCylinderToOrder } from '@/lib/server/application/orders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request, context: { params: { orderId: string } }) => {
  const orderId = routeGuid('orderId', context.params.orderId);
  const body = await bindBody(request, { cylinderId: 'guid?' }, 'command');
  const result = await addCylinderToOrder({ orderId, cylinderId: body.cylinderId }, requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
