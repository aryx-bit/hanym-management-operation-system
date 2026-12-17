import { NextResponse } from 'next/server';
import {
  MAX_ARCHIVE_FILE_BYTES,
  ValidationError,
  archiveExtensionForMime,
  archiveMimeForExtension,
  normalizeArchiveMime,
  validateArchiveFileSignature,
} from '@hanyym/domain';
import { handleApiError } from '@/server/http';
import {
  putBufferObject,
  readLocalObjectBuffer,
  verifyLocalPresignToken,
} from '@/server/storage';

async function readBodyWithLimit(req: Request, limitBytes: number): Promise<Buffer> {
  const contentLength = req.headers.get('content-length');
  if (contentLength && Number(contentLength) > limitBytes) {
    throw new ValidationError('FILE_TOO_LARGE', 'Ukuran file melebihi batas maksimal 20 MB');
  }
  if (!req.body) {
    throw new ValidationError('EMPTY_BODY', 'Isi file kosong');
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > limitBytes) {
        await reader.cancel();
        throw new ValidationError('FILE_TOO_LARGE', 'Ukuran file melebihi batas maksimal 20 MB');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (total === 0) {
    throw new ValidationError('EMPTY_BODY', 'Isi file kosong');
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total);
}

export async function PUT(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get('key') ?? '';
    const exp = Number(searchParams.get('exp') ?? '0');
    const sig = searchParams.get('sig') ?? '';
    const mime = normalizeArchiveMime(searchParams.get('mime') ?? '');

    if (!key || !key.includes('/')) {
      throw new ValidationError('STORAGE_KEY_INVALID', 'Storage key tidak sah');
    }
    const expectedExt = archiveExtensionForMime(mime);
    if (!key.toLowerCase().endsWith(expectedExt)) {
      throw new ValidationError('EXTENSION_MISMATCH', 'Ekstensi file tidak sesuai tipe MIME');
    }

    verifyLocalPresignToken('PUT', key, exp, sig, mime);
    const body = await readBodyWithLimit(req, MAX_ARCHIVE_FILE_BYTES);
    validateArchiveFileSignature(mime, body);
    const saved = await putBufferObject(key, body, mime);

    return NextResponse.json(saved, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get('key') ?? '';
    const exp = Number(searchParams.get('exp') ?? '0');
    const sig = searchParams.get('sig') ?? '';
    const inline = searchParams.get('inline') === '1';
    const rawName = searchParams.get('name') ?? 'file';
    const safeName = rawName.replace(/[^\w.\- ()]/g, '_').slice(0, 180) || 'file';

    verifyLocalPresignToken('GET', key, exp, sig);
    const buf = await readLocalObjectBuffer(key);
    const ext = key.includes('.') ? key.slice(key.lastIndexOf('.') + 1).toLowerCase() : '';
    const contentType = archiveMimeForExtension(ext) ?? 'application/octet-stream';
    const canInline = inline && contentType !== 'application/octet-stream';

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `${canInline ? 'inline' : 'attachment'}; filename="${safeName}"`,
        'Cache-Control': 'private, max-age=60',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Frame-Options': 'DENY',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
