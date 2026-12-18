import { requireQuery } from '@/lib/server/api/binding';
import { requestRepos } from '@/lib/server/api/context';
import { getOrderStatusByPhone } from '@/lib/server/application/tracking/getOrderStatusByPhone';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async (request) => {
  const phone = requireQuery(request, 'phone');
  const result = await getOrderStatusByPhone(phone, requestRepos());
  if (!result.ok) {
    return json({ error: result.error }, 400);
  }
  return json(result.value);
});
