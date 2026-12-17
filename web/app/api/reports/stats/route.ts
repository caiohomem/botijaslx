import { queryInt } from '@/lib/server/api/binding';
import { getDashboardStats } from '@/lib/server/application/reports/dashboardStats';
import { apiRoute, json } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

export const GET = apiRoute(async (request) => {
  const days = queryInt(request, 'days', 7);
  const safeDays = days >= 1 && days <= 365 ? days : 7;
  return json(await getDashboardStats(safeDays));
});
