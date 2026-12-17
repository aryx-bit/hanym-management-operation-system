import { requireSessionUser } from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';
import { listPayrollForClosing } from '@/server/services/closing-payroll.service';
import { createPresignedDownloadUrl } from '@/server/storage';

export async function GET(req: Request) {
  try {
    const scope = await requireSessionUser();
    const { searchParams } = new URL(req.url);
    const closingId = searchParams.get('closingId') ?? undefined;
    const data = await listPayrollForClosing(scope, closingId);

    const enrichedRows = await Promise.all(
      data.rows.map(async (row) => {
        if (!row.pdfUrl) {
          return { ...row, presignedPdfUrl: null };
        }
        const signed = await createPresignedDownloadUrl({
          storageKey: row.pdfUrl,
          fileName: row.pdfUrl.split('/').pop() ?? 'slip-gaji.pdf',
          inline: true,
        });
        return { ...row, presignedPdfUrl: signed.url };
      }),
    );

    return jsonOk({ period: data.period, rows: enrichedRows });
  } catch (err) {
    return handleApiError(err);
  }
}
