import { requestRepos } from '@/lib/server/api/context';
import { getFillingQueue } from '@/lib/server/application/cylinders/actions';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async () => json({ cylinders: await getFillingQueue(requestRepos().cylinders) }));
