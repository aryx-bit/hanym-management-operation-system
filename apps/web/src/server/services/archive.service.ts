import { randomUUID } from 'node:crypto';
import {
  and,
  archiveFiles,
  archiveFolders,
  asc,
  closingPeriods,
  desc,
  eq,
  ilike,
  salesOrders,
  warehouses,
  withScopedTx,
  writeAuditLog,
} from '@hanyym/db';
import {
  ARCHIVE_SUBFOLDERS,
  type ArchiveCategory,
  archiveExtensionForMime,
  assertPermission,
  assertWarehouseAccess,
  buildClosingArchiveRoot,
  ForbiddenError,
  normalizeArchiveMime,
  NotFoundError,
  type SessionScope,
  ValidationError,
  validateArchiveUploadMeta,
} from '@hanyym/domain';
import {
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  verifyUploadedObjectChecksum,
} from '../storage.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeFolderPath(raw: string): string {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.includes('\0') ||
    trimmed.includes('\\') ||
    trimmed.includes('//') ||
    trimmed.includes('\r') ||
    trimmed.includes('\n')
  ) {
    throw new ValidationError('FOLDER_SCOPE', 'Folder arsip tidak sah');
  }
  const cleaned = trimmed.replace(/^\/+/, '').replace(/\/+$/, '');
  const segments = cleaned.split('/');
  if (segments.length === 0 || segments.some((s) => !s || s === '.' || s === '..')) {
    throw new ValidationError('FOLDER_SCOPE', 'Folder arsip tidak sah');
  }
  return cleaned;
}

export async function browseArchive(
  scope: SessionScope,
  filters?: {
    warehouseId?: string;
    closingId?: string;
    category?: ArchiveCategory;
    query?: string;
  },
) {
  assertPermission(scope, 'archive:read');

  return withScopedTx(scope, async (tx) => {
    const folderWhere =
      scope.role === 'OWNER' ? undefined : eq(archiveFolders.warehouseId, scope.warehouseId!);
    const folders = await tx
      .select()
      .from(archiveFolders)
      .where(folderWhere)
      .orderBy(asc(archiveFolders.folderPath));

    const whereClauses = [];
    const scopedWarehouseId = scope.role === 'OWNER' ? filters?.warehouseId : scope.warehouseId;
    if (filters?.warehouseId) {
      assertWarehouseAccess(scope, filters.warehouseId);
    }
    if (scopedWarehouseId) {
      whereClauses.push(eq(archiveFiles.warehouseId, scopedWarehouseId));
    }
    if (filters?.closingId) {
      whereClauses.push(eq(archiveFiles.closingId, filters.closingId));
    }
    if (filters?.category) {
      whereClauses.push(eq(archiveFiles.category, filters.category));
    }
    if (filters?.query && filters.query.trim().length > 0) {
      whereClauses.push(ilike(archiveFiles.fileName, `%${filters.query.trim()}%`));
    }

    const files = await tx
      .select()
      .from(archiveFiles)
      .where(whereClauses.length > 0 ? and(...whereClauses) : undefined)
      .orderBy(desc(archiveFiles.createdAt))
      .limit(100);

    return {
      folders,
      files,
    };
  });
}

export async function requestArchivePresignUpload(
  scope: SessionScope,
  input: {
    warehouseId?: string;
    closingId?: string | null;
    spId?: string | null;
    year: number;
    month: number;
    closingNo: 1 | 2;
    category: ArchiveCategory;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  },
) {
  assertPermission(scope, 'archive:upload');
  if (input.category === 'SLIP_GAJI') {
    throw new ForbiddenError('ARCHIVE_IMMUTABLE', 'Slip gaji hanya dibuat otomatis saat Lock Closing');
  }

  const mimeType = normalizeArchiveMime(input.mimeType);
  validateArchiveUploadMeta({ mimeType, sizeBytes: input.sizeBytes });

  const warehouseId = scope.role === 'OWNER' ? input.warehouseId : scope.warehouseId;
  if (!warehouseId) {
    throw new ValidationError('WAREHOUSE_REQUIRED', 'Gudang arsip wajib diisi');
  }
  assertWarehouseAccess(scope, warehouseId);

  return withScopedTx(scope, async (tx) => {
    const [wh] = await tx.select().from(warehouses).where(eq(warehouses.id, warehouseId)).limit(1);
    if (!wh) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Gudang tidak ditemukan');
    }

    const root = buildClosingArchiveRoot(wh.code, input.year, input.month, input.closingNo);
    const sub = ARCHIVE_SUBFOLDERS[input.category];
    const folderPath = `${root}/${sub}`;
    const extension = archiveExtensionForMime(mimeType);
    const storageKey = `${folderPath.replace(/^\//, '')}/${randomUUID()}${extension}`;

    const presigned = await createPresignedUploadUrl({
      storageKey,
      mimeType,
    });

    return {
      ...presigned,
      storageKey,
      folderPath,
      warehouseId,
      mimeType,
    };
  });
}

export async function commitArchiveUpload(
  scope: SessionScope,
  input: {
    warehouseId: string;
    closingId?: string | null;
    spId?: string | null;
    folderPath: string;
    fileName: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
    checksumSha256?: string;
    category: ArchiveCategory;
  },
) {
  assertPermission(scope, 'archive:upload');
  assertWarehouseAccess(scope, input.warehouseId);

  const mimeType = normalizeArchiveMime(input.mimeType);
  validateArchiveUploadMeta({ mimeType, sizeBytes: input.sizeBytes });
  const extension = archiveExtensionForMime(mimeType);
  const cleanedFolder = normalizeFolderPath(input.folderPath);
  const canonicalFolderPath = `/${cleanedFolder}`;

  if (
    !input.storageKey ||
    input.storageKey.includes('\\') ||
    input.storageKey.includes('\0') ||
    input.storageKey.startsWith('/')
  ) {
    throw new ValidationError('STORAGE_KEY_INVALID', 'Storage key tidak sah');
  }

  const expectedFileName = new RegExp(
    `^${escapeRegex(cleanedFolder)}\\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}${escapeRegex(extension)}$`,
  );
  if (!expectedFileName.test(input.storageKey)) {
    throw new ValidationError('STORAGE_KEY_INVALID', 'Storage key tidak sesuai folder arsip');
  }

  return withScopedTx(scope, async (tx) => {
    const [wh] = await tx
      .select({ id: warehouses.id, code: warehouses.code })
      .from(warehouses)
      .where(eq(warehouses.id, input.warehouseId))
      .limit(1);
    if (!wh) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Gudang tidak ditemukan');
    }

    const categoryFolder = ARCHIVE_SUBFOLDERS[input.category];
    const expectedFolder = new RegExp(
      `^HANYYM-Archive\\/${escapeRegex(wh.code)}\\/\\d{4}\\/\\d{2}\\/Closing-[12]\\/${escapeRegex(categoryFolder)}$`,
    );
    if (!expectedFolder.test(cleanedFolder)) {
      throw new ValidationError('FOLDER_SCOPE', 'Folder arsip tidak sesuai gudang atau kategori');
    }

    if (input.closingId) {
      const [closing] = await tx
        .select({ id: closingPeriods.id })
        .from(closingPeriods)
        .where(
          and(
            eq(closingPeriods.id, input.closingId),
            eq(closingPeriods.warehouseId, input.warehouseId),
          ),
        )
        .limit(1);
      if (!closing) {
        throw new ValidationError('CLOSING_SCOPE', 'Closing periode tidak sesuai gudang arsip');
      }
    }

    if (input.spId) {
      const [sp] = await tx
        .select({ id: salesOrders.id })
        .from(salesOrders)
        .where(
          and(eq(salesOrders.id, input.spId), eq(salesOrders.warehouseId, input.warehouseId)),
        )
        .limit(1);
      if (!sp) {
        throw new ValidationError('SP_SCOPE', 'Surat pesanan tidak sesuai gudang arsip');
      }
    }

    const verified = await verifyUploadedObjectChecksum(input.storageKey, input.checksumSha256);

    await tx
      .insert(archiveFolders)
      .values({
        warehouseId: input.warehouseId,
        closingId: input.closingId ?? null,
        folderPath: canonicalFolderPath,
      })
      .onConflictDoNothing();

    const [created] = await tx
      .insert(archiveFiles)
      .values({
        warehouseId: input.warehouseId,
        closingId: input.closingId ?? null,
        spId: input.spId ?? null,
        folderPath: canonicalFolderPath,
        fileName: input.fileName.replace(/[^\w.\- ()]/g, '_').slice(0, 180) || 'file',
        storageKey: input.storageKey,
        mimeType,
        sizeBytes: verified.sizeBytes || input.sizeBytes,
        checksumSha256: verified.checksumSha256,
        category: input.category,
        uploadedBy: scope.userId,
      })
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId: input.warehouseId,
      entity: 'archive_files',
      entityId: created!.id,
      action: 'COMMIT_UPLOAD',
      after: {
        storageKey: created!.storageKey,
        category: created!.category,
        checksumSha256: created!.checksumSha256,
      },
    });

    return created!;
  });
}

export async function getArchivePresignedReadUrl(
  scope: SessionScope,
  fileId: string,
  inline: boolean,
) {
  assertPermission(scope, 'archive:read');

  return withScopedTx(scope, async (tx) => {
    const [file] = await tx
      .select()
      .from(archiveFiles)
      .where(
        scope.role === 'OWNER'
          ? eq(archiveFiles.id, fileId)
          : and(eq(archiveFiles.id, fileId), eq(archiveFiles.warehouseId, scope.warehouseId!)),
      )
      .limit(1);

    if (!file) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'File arsip tidak ditemukan');
    }
    assertWarehouseAccess(scope, file.warehouseId);

    return createPresignedDownloadUrl({
      storageKey: file.storageKey,
      fileName: file.fileName,
      inline,
    });
  });
}
