import { routeGuid } from '@/lib/server/api/binding';
import { deleteDebugCylinderRef } from '@/lib/server/application/debug/debugApi';
import { apiRoute, noContent } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const DELETE = apiRoute(async (_request, context: { params: { orderId: string; cylinderId: string } }) => {
  await deleteDebugCylinderRef(
    routeGuid('orderId', context.params.orderId),
    routeGuid('cylinderId', context.params.cylinderId),
  );
  return noContent();
});