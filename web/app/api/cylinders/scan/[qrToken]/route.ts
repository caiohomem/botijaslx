import { requestRepos } from '@/lib/server/api/context';
import { getCylinderByToken } from '@/lib/server/application/cylinders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async (_request, context: { params: { qrToken: string } }) => {
  const result = await getCylinderByToken(decodeURIComponent(context.params.qrToken), requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 404);
  }
  return json(result.value);
});
