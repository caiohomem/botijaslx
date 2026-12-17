import { routeGuid } from '@/lib/server/api/binding';
import { deleteDebugCustomer } from '@/lib/server/application/debug/debugApi';
import { apiRoute, noContent } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const DELETE = apiRoute(async (_request, context: { params: { customerId: string } }) => {
  await deleteDebugCustomer(routeGuid('customerId', context.params.customerId));
  return noContent();
});
