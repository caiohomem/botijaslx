import { routeGuid } from '@/lib/server/api/binding';
import { deleteDebugOrder } from '@/lib/server/application/debug/debugApi';
import { apiRoute, noContent } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const DELETE = apiRoute(async (_request, context: { params: { orderId: string } }) => {
  await deleteDebugOrder(routeGuid('orderId', context.params.orderId));
  return noContent();
});
