import { requireSessionUser } from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';
import { getSalesOrderDetail } from '@/server/services/sp.service';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const scope = await requireSessionUser();
    const { id } = await context.params;
    const detail = await getSalesOrderDetail(scope, id);
    return jsonOk(detail);
  } catch (err) {
    return handleApiError(err);
  }
}
