import { bindBody } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { markCylindersReadyBatch } from '@/lib/server/application/cylinders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const POST = apiRoute(async (request) => {
  const body = await bindBody(request, { orderId: 'guid' }, 'request');
  const result = await markCylindersReadyBatch(body.orderId, requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
