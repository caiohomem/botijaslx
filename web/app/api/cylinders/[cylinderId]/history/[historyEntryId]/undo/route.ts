import { bindBody, routeGuid } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { undoHistoryAction } from '@/lib/server/application/cylinders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(
  async (request, context: { params: { cylinderId: string; historyEntryId: string } }) => {
    const body = await bindBody(request, { comment: 'string' }, 'request');
    const result = await undoHistoryAction(
      {
        cylinderId: routeGuid('cylinderId', context.params.cylinderId),
        historyEntryId: routeGuid('historyEntryId', context.params.historyEntryId),
        comment: body.comment,
      },
      requestRepos(),
    );
    if (!result.ok) {
      return json({ error: result.error }, 400);
    }
    return json(result.value);
  },
);
