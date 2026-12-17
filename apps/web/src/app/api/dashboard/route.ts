import { requireSessionUser } from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';
import { getDashboardMetrics } from '@/server/services/master.service';

export async function GET() {
  try {
    const scope = await requireSessionUser();
    const metrics = await getDashboardMetrics(scope);
    return jsonOk(metrics);
  } catch (err) {
    return handleApiError(err);
  }
}
