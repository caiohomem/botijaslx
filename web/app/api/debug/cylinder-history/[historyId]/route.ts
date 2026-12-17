import { routeGuid } from '@/lib/server/api/binding';
import { deleteDebugHistory } from '@/lib/server/application/debug/debugApi';
import { apiRoute, noContent } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const DELETE = apiRoute(async (_request, context: { params: { historyId: string } }) => {
  await deleteDebugHistory(routeGuid('historyId', context.params.historyId));
  return noContent();
});
