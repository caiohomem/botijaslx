import { bindBody, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { cancelOrder } from '@/lib/server/application/orders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request, context: { params: { orderId: string } }) => {
  const orderId = routeGuid('orderId', context.params.orderId);
  const body = await bindBody(request, { notes: 'string' }, 'request');
  const result = await cancelOrder({ orderId, notes: body.notes }, requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
