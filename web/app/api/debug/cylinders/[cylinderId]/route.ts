import { routeGuid } from '@/lib/server/api/binding';
import { deleteDebugCylinder } from '@/lib/server/application/debug/debugApi';
import { apiRoute, noContent } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const DELETE = apiRoute(async (_request, context: { params: { cylinderId: string } }) => {
  await deleteDebugCylinder(routeGuid('cylinderId', context.params.cylinderId));
  return noContent();
});
