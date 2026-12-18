import { bindBody, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { scanCylinderToOrder } from '@/lib/server/application/orders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request, context: { params: { orderId: string } }) => {
  const orderId = routeGuid('orderId', context.params.orderId);
  const body = await bindBody(request, { qrToken: 'string' }, 'command');
  const result = await scanCylinderToOrder({ orderId, qrToken: body.qrToken }, requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
