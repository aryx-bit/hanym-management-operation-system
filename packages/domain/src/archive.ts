import { ValidationError } from './errors.js';

export const ARCHIVE_CATEGORIES = [
  'SP_BUKTI_KIRIM',
  'SURAT_JALAN_INBOUND',
  'BUKTI_KASBON',
  'BERITA_ACARA_CN_MINREF',
  'SLIP_GAJI',
  'OPNAME',
  'LAINNYA',
] as const;

export type ArchiveCategory = (typeof ARCHIVE_CATEGORIES)[number];

export const ARCHIVE_SUBFOLDERS: Record<ArchiveCategory, string> = {
  SP_BUKTI_KIRIM: '01-SP-dan-Bukti-Kirim',
  SURAT_JALAN_INBOUND: '02-Surat-Jalan-Inbound',
  BUKTI_KASBON: '03-Bukti-Kasbon-dan-Ops',
  BERITA_ACARA_CN_MINREF: '04-Berita-Acara-CN-MINREF',
  SLIP_GAJI: '05-Slip-Gaji-Terkunci',
  OPNAME: '02-Surat-Jalan-Inbound',
  LAINNYA: '03-Bukti-Kasbon-dan-Ops',
};

export const MAX_ARCHIVE_FILE_BYTES = 20 * 1024 * 1024;

export const ARCHIVE_MIME_EXTENSIONS = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
} as const;

export type ArchiveMimeType = keyof typeof ARCHIVE_MIME_EXTENSIONS;

export function normalizeArchiveMime(mimeType: string): string {
  return mimeType.split(';')[0]!.trim().toLowerCase();
}

export function archiveExtensionForMime(mimeType: string): string {
  const normalized = normalizeArchiveMime(mimeType);
  const ext = (ARCHIVE_MIME_EXTENSIONS as Record<string, string>)[normalized];
  if (!ext) {
    throw new ValidationError('UNSUPPORTED_MEDIA', `Tipe MIME tidak diizinkan: ${mimeType}`);
  }
  return ext;
}

export function archiveMimeForExtension(ext: string): string | null {
  const normalized = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
  for (const [mime, extension] of Object.entries(ARCHIVE_MIME_EXTENSIONS)) {
    if (extension === normalized) return mime;
  }
  return null;
}

export function validateArchiveFileSignature(mimeType: string, bytes: Uint8Array): void {
  const normalized = normalizeArchiveMime(mimeType);
  const matches =
    normalized === 'application/pdf'
      ? bytes.length >= 5 &&
        bytes[0] === 0x25 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x44 &&
        bytes[3] === 0x46 &&
        bytes[4] === 0x2d
      : normalized === 'image/png'
        ? bytes.length >= 8 &&
          bytes[0] === 0x89 &&
          bytes[1] === 0x50 &&
          bytes[2] === 0x4e &&
          bytes[3] === 0x47 &&
          bytes[4] === 0x0d &&
          bytes[5] === 0x0a &&
          bytes[6] === 0x1a &&
          bytes[7] === 0x0a
        : normalized === 'image/jpeg'
          ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
          : normalized === 'image/webp'
            ? bytes.length >= 12 &&
              bytes[0] === 0x52 &&
              bytes[1] === 0x49 &&
              bytes[2] === 0x46 &&
              bytes[3] === 0x46 &&
              bytes[8] === 0x57 &&
              bytes[9] === 0x45 &&
              bytes[10] === 0x42 &&
              bytes[11] === 0x50
            : false;
  if (!matches) {
    throw new ValidationError(
      'FILE_SIGNATURE_MISMATCH',
      'Isi file tidak sesuai dengan tipe file yang dinyatakan',
    );
  }
}

export function buildClosingArchiveRoot(
  warehouseCode: string,
  year: number,
  month: number,
  closingNo: 1 | 2,
): string {
  const mm = String(month).padStart(2, '0');
  return `/HANYYM-Archive/${warehouseCode}/${year}/${mm}/Closing-${closingNo}`;
}

export function buildStandardClosingFolders(
  warehouseCode: string,
  year: number,
  month: number,
  closingNo: 1 | 2,
): string[] {
  const root = buildClosingArchiveRoot(warehouseCode, year, month, closingNo);
  return [
    `${root}/01-SP-dan-Bukti-Kirim`,
    `${root}/02-Surat-Jalan-Inbound`,
    `${root}/03-Bukti-Kasbon-dan-Ops`,
    `${root}/04-Berita-Acara-CN-MINREF`,
    `${root}/05-Slip-Gaji-Terkunci`,
  ];
}

export function buildPayslipFileName(
  userId: string,
  year: number,
  month: number,
  closingNo: 1 | 2,
): string {
  const mm = String(month).padStart(2, '0');
  return `SLIP-${userId}-${year}-${mm}-C${closingNo}.pdf`;
}

export function validateArchiveUploadMeta(params: {
  mimeType: string;
  sizeBytes: number;
}): void {
  archiveExtensionForMime(params.mimeType);
  if (!Number.isInteger(params.sizeBytes) || params.sizeBytes <= 0 || params.sizeBytes > MAX_ARCHIVE_FILE_BYTES) {
    throw new ValidationError('FILE_TOO_LARGE', 'Ukuran file arsip harus > 0 dan maksimal 20 MB');
  }
}

export function computeSouvenirTriggerIndex(totalUnitsSold: number): number {
  if (totalUnitsSold < 0) {
    return 0;
  }
  return Math.floor(totalUnitsSold / 200);
}
