import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  ConflictError,
  ForbiddenError,
  MAX_ARCHIVE_FILE_BYTES,
  ValidationError,
  archiveMimeForExtension,
  validateArchiveFileSignature,
} from '@hanyym/domain';
import { readPresignSecretString } from '@/lib/auth-secret';

const PUT_TTL_SEC = 15 * 60;
const GET_TTL_SEC = 5 * 60;

function getLocalStorageRoot(): string {
  return path.resolve(process.cwd(), '../../.local-s3');
}

function isLocalMode(): boolean {
  return (process.env.S3_MODE ?? 'local') === 'local';
}

function getS3Client(): S3Client {
  const endpoint = process.env.S3_ENDPOINT ?? 'http://127.0.0.1:9009';
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  if (process.env.NODE_ENV === 'production') {
    if (!accessKeyId || !secretAccessKey || !process.env.S3_BUCKET_NAME) {
      throw new Error('S3_ENDPOINT, S3_BUCKET_NAME, dan kredensial S3 wajib diisi di production');
    }
    if (!endpoint.startsWith('https://')) {
      throw new Error('S3_ENDPOINT harus memakai HTTPS di production');
    }
  }

  return new S3Client({
    region: process.env.S3_REGION ?? 'auto',
    endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: accessKeyId ?? 'hanyym_minio',
      secretAccessKey: secretAccessKey ?? 'hanyym_minio_secret_pw',
    },
  });
}

function signLocalToken(
  method: 'PUT' | 'GET',
  storageKey: string,
  expiresEpochSec: number,
  mimeType?: string,
): string {
  const payload =
    method === 'PUT'
      ? `PUT:${storageKey}:${expiresEpochSec}:${(mimeType ?? '').trim().toLowerCase()}`
      : `GET:${storageKey}:${expiresEpochSec}`;
  return createHmac('sha256', readPresignSecretString()).update(payload).digest('hex');
}

export function verifyLocalPresignToken(
  method: 'PUT' | 'GET',
  storageKey: string,
  expiresEpochSec: number,
  sigHex: string,
  mimeType?: string,
): void {
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(expiresEpochSec) || nowSec > expiresEpochSec) {
    throw new ForbiddenError('PRESIGN_EXPIRED', 'Presigned URL telah kedaluwarsa');
  }
  if (!/^[a-f0-9]{64}$/i.test(sigHex)) {
    throw new ForbiddenError('PRESIGN_INVALID', 'Tanda tangan Presigned URL tidak sah');
  }
  const expected = Buffer.from(
    signLocalToken(method, storageKey, expiresEpochSec, mimeType),
    'hex',
  );
  const actual = Buffer.from(sigHex, 'hex');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new ForbiddenError('PRESIGN_INVALID', 'Tanda tangan Presigned URL tidak sah');
  }
}

export async function createPresignedUploadUrl(params: {
  storageKey: string;
  mimeType: string;
}): Promise<{ uploadUrl: string; expiresInSeconds: number }> {
  // Proxy uploads through our bounded route in both local and S3 modes. A raw
  // S3 presigned PUT cannot express a reliable 20 MB maximum; proxying gives
  // the server a chance to enforce the byte cap before persisting the object.
  const exp = Math.floor(Date.now() / 1000) + PUT_TTL_SEC;
  const sig = signLocalToken('PUT', params.storageKey, exp, params.mimeType);
  const qs = new URLSearchParams({
    key: params.storageKey,
    exp: String(exp),
    sig,
    mime: params.mimeType,
  });
  return {
    uploadUrl: `/api/files/object?${qs.toString()}`,
    expiresInSeconds: PUT_TTL_SEC,
  };
}

export async function createPresignedDownloadUrl(params: {
  storageKey: string;
  fileName: string;
  inline: boolean;
}): Promise<{ url: string; expiresInSeconds: number }> {
  const safeFileName = params.fileName.replace(/["\\\r\n]/g, '_');
  const disposition = params.inline
    ? `inline; filename="${safeFileName}"`
    : `attachment; filename="${safeFileName}"`;

  if (isLocalMode()) {
    const exp = Math.floor(Date.now() / 1000) + GET_TTL_SEC;
    const sig = signLocalToken('GET', params.storageKey, exp);
    const qs = new URLSearchParams({
      key: params.storageKey,
      exp: String(exp),
      sig,
      inline: params.inline ? '1' : '0',
      name: safeFileName,
    });
    return {
      url: `/api/files/object?${qs.toString()}`,
      expiresInSeconds: GET_TTL_SEC,
    };
  }

  const s3 = getS3Client();
  const bucket = process.env.S3_BUCKET_NAME ?? 'hanyym-archive';
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: params.storageKey,
    ResponseContentDisposition: disposition,
  });
  const url = await getSignedUrl(s3, command, { expiresIn: GET_TTL_SEC });
  return { url, expiresInSeconds: GET_TTL_SEC };
}

function safeLocalPath(storageKey: string): string {
  if (!storageKey || storageKey.includes('\0') || storageKey.includes('\\')) {
    throw new ForbiddenError('FOLDER_SCOPE', 'Storage key tidak sah');
  }
  const root = getLocalStorageRoot();
  const relative = storageKey.replace(/^\/+/, '');
  const full = path.resolve(root, relative);
  if (full !== root && !full.startsWith(`${root}${path.sep}`)) {
    throw new ForbiddenError('FOLDER_SCOPE', 'Storage key tidak sah');
  }
  return full;
}

export async function putBufferObject(
  storageKey: string,
  buffer: Buffer,
  mimeType: string,
): Promise<{ checksumSha256: string; sizeBytes: number }> {
  if (buffer.byteLength > MAX_ARCHIVE_FILE_BYTES) {
    throw new ValidationError('FILE_TOO_LARGE', 'Ukuran file melebihi batas maksimal 20 MB');
  }
  const checksumSha256 = createHash('sha256').update(buffer).digest('hex');

  if (isLocalMode()) {
    const full = safeLocalPath(storageKey);
    await mkdir(path.dirname(full), { recursive: true });
    try {
      await writeFile(full, buffer, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new ConflictError(
          'STORAGE_OBJECT_EXISTS',
          'Objek arsip sudah pernah diunggah dan tidak dapat ditimpa',
        );
      }
      throw error;
    }
    return { checksumSha256, sizeBytes: buffer.byteLength };
  }

  const s3 = getS3Client();
  const bucket = process.env.S3_BUCKET_NAME ?? 'hanyym-archive';
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: storageKey,
      Body: buffer,
      ContentType: mimeType,
      IfNoneMatch: '*',
    }),
  );
  return { checksumSha256, sizeBytes: buffer.byteLength };
}

export async function readLocalObjectBuffer(storageKey: string): Promise<Buffer> {
  const full = safeLocalPath(storageKey);
  try {
    return await readFile(full);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'EISDIR') {
      throw new ValidationError('UPLOAD_NOT_FOUND', 'Objek file tidak ditemukan di penyimpanan');
    }
    throw err;
  }
}

async function readS3ObjectBuffer(storageKey: string): Promise<Buffer> {
  const s3 = getS3Client();
  const bucket = process.env.S3_BUCKET_NAME ?? 'hanyym-archive';
  const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: storageKey }));
  const expectedSize = head.ContentLength ?? 0;
  if (expectedSize <= 0 || expectedSize > MAX_ARCHIVE_FILE_BYTES) {
    throw new ValidationError('FILE_TOO_LARGE', 'Ukuran file harus > 0 dan maksimal 20 MB');
  }

  const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }));
  if (!object.Body) {
    throw new ValidationError('UPLOAD_NOT_FOUND', 'Objek file tidak ditemukan di penyimpanan');
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of object.Body as AsyncIterable<Uint8Array>) {
    const bytes = Buffer.from(chunk);
    total += bytes.byteLength;
    if (total > MAX_ARCHIVE_FILE_BYTES) {
      throw new ValidationError('FILE_TOO_LARGE', 'Ukuran file melebihi batas maksimal 20 MB');
    }
    chunks.push(bytes);
  }
  if (total === 0 || total !== expectedSize) {
    throw new ValidationError('UPLOAD_SIZE_MISMATCH', 'Ukuran file berubah saat verifikasi');
  }

  return Buffer.concat(chunks, total);
}

export async function verifyUploadedObjectChecksum(
  storageKey: string,
  expectedSha256?: string,
): Promise<{ checksumSha256: string; sizeBytes: number }> {
  if (expectedSha256 && !/^[a-f0-9]{64}$/i.test(expectedSha256)) {
    throw new ValidationError('CHECKSUM_INVALID', 'Checksum SHA-256 harus berupa 64 karakter hex');
  }

  if (isLocalMode()) {
    const buf = await readLocalObjectBuffer(storageKey);
    if (buf.byteLength <= 0 || buf.byteLength > MAX_ARCHIVE_FILE_BYTES) {
      throw new ValidationError('FILE_TOO_LARGE', 'Ukuran file harus > 0 dan maksimal 20 MB');
    }
    const extension = storageKey.slice(storageKey.lastIndexOf('.') + 1);
    const mimeType = archiveMimeForExtension(extension);
    if (!mimeType) {
      throw new ValidationError('UNSUPPORTED_MEDIA', 'Tipe file arsip tidak diizinkan');
    }
    validateArchiveFileSignature(mimeType, buf);
    const actual = createHash('sha256').update(buf).digest('hex');
    if (expectedSha256 && expectedSha256.toLowerCase() !== actual.toLowerCase()) {
      throw new ValidationError('CHECKSUM_MISMATCH', 'Hash SHA-256 file unggahan tidak cocok');
    }
    return { checksumSha256: actual, sizeBytes: buf.byteLength };
  }
  if (!expectedSha256 || expectedSha256.length !== 64) {
    throw new ValidationError('CHECKSUM_REQUIRED', 'Checksum SHA-256 64 karakter hex wajib disertakan');
  }

  const buffer = await readS3ObjectBuffer(storageKey);
  const extension = storageKey.slice(storageKey.lastIndexOf('.') + 1);
  const mimeType = archiveMimeForExtension(extension);
  if (!mimeType) {
    throw new ValidationError('UNSUPPORTED_MEDIA', 'Tipe file arsip tidak diizinkan');
  }
  validateArchiveFileSignature(mimeType, buffer);
  const actual = createHash('sha256').update(buffer).digest('hex');
  if (actual.toLowerCase() !== expectedSha256.toLowerCase()) {
    throw new ValidationError('CHECKSUM_MISMATCH', 'Hash SHA-256 file unggahan tidak cocok');
  }
  return { checksumSha256: actual, sizeBytes: buffer.byteLength };
}
