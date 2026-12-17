import { ARCHIVE_CATEGORIES, type ArchiveCategory } from '@hanyym/domain';
import { z } from 'zod';
import { requireSessionUser } from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';
import {
  browseArchive,
  commitArchiveUpload,
  getArchivePresignedReadUrl,
  requestArchivePresignUpload,
} from '@/server/services/archive.service';

const PostArchiveSchema = z.discriminatedUnion('step', [
  z.object({
    step: z.literal('PRESIGN'),
    warehouseId: z.string().uuid().optional(),
    closingId: z.string().uuid().nullable().optional(),
    spId: z.string().uuid().nullable().optional(),
    year: z.number().int().min(2024).max(2100),
    month: z.number().int().min(1).max(12),
    closingNo: z.union([z.literal(1), z.literal(2)]),
    category: z.enum(ARCHIVE_CATEGORIES),
    mimeType: z.string().min(3).max(100),
    fileName: z.string().min(1).max(255),
    sizeBytes: z.number().int().positive().max(20 * 1024 * 1024),
  }),
  z.object({
    step: z.literal('COMMIT'),
    warehouseId: z.string().uuid(),
    closingId: z.string().uuid().nullable().optional(),
    spId: z.string().uuid().nullable().optional(),
    folderPath: z.string().min(3).max(500),
    fileName: z.string().min(1).max(255),
    storageKey: z.string().min(3).max(600),
    mimeType: z.string().min(3).max(100),
    sizeBytes: z.number().int().positive().max(20 * 1024 * 1024),
    checksumSha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
    category: z.enum(ARCHIVE_CATEGORIES),
  }),
]);

export async function GET(req: Request) {
  try {
    const scope = await requireSessionUser();
    const { searchParams } = new URL(req.url);
    const presignFileId = searchParams.get('presignFileId');
    if (presignFileId) {
      const inline = searchParams.get('inline') !== '0';
      const signed = await getArchivePresignedReadUrl(scope, presignFileId, inline);
      return jsonOk(signed);
    }

    const categoryRaw = searchParams.get('category');
    const category =
      categoryRaw && (ARCHIVE_CATEGORIES as readonly string[]).includes(categoryRaw)
        ? (categoryRaw as ArchiveCategory)
        : undefined;

    const data = await browseArchive(scope, {
      warehouseId: searchParams.get('warehouseId') ?? undefined,
      closingId: searchParams.get('closingId') ?? undefined,
      category,
      query: (searchParams.get('q') ?? '').slice(0, 120) || undefined,
    });
    return jsonOk(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const scope = await requireSessionUser();
    const body = PostArchiveSchema.parse(await req.json());
    if (body.step === 'PRESIGN') {
      return jsonOk(await requestArchivePresignUpload(scope, body));
    }
    return jsonOk(await commitArchiveUpload(scope, body), 201);
  } catch (err) {
    return handleApiError(err);
  }
}
