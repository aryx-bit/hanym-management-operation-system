'use client';

import type { ArchiveCategory } from '@hanyym/domain';
import { formatRupiah } from '@hanyym/domain';

export function fmtRp(value: string | number | bigint | null | undefined): string {
  if (value === null || value === undefined || value === '') return formatRupiah(0n);
  try {
    return formatRupiah(BigInt(String(value).split('.')[0] || '0'));
  } catch {
    return 'Rp 0';
  }
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function apiFetch<T>(
  url: string,
  options?: RequestInit & { idempotent?: boolean },
): Promise<T> {
  const headers = new Headers(options?.headers);
  if (options?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options?.idempotent && !headers.has('Idempotency-Key')) {
    headers.set('Idempotency-Key', newIdempotencyKey());
  }

  const requestInit: RequestInit = {
    ...options,
    headers,
  };

  let res = await fetch(url, requestInit);

  // Access token berumur 15 menit; bila kedaluwarsa (401) coba pulihkan sesi
  // sekali lewat refresh cookie lalu ulangi request yang sama.
  const isAuthEndpoint = url.startsWith('/api/auth/');
  if (res.status === 401 && !isAuthEndpoint) {
    const refreshRes = await fetch('/api/auth/refresh', { method: 'POST' });
    if (refreshRes.ok) {
      res = await fetch(url, requestInit);
    } else if (refreshRes.status === 401 && typeof window !== 'undefined') {
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login');
      }
    }
  }

  const json = (await res.json().catch(() => ({}))) as T & {
    error?: { code?: string; message?: string };
  };

  if (!res.ok) {
    throw new Error(json?.error?.message ?? `Permintaan gagal (${res.status})`);
  }
  return json;
}

async function sha256HexBrowser(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function uploadFileToArchive(params: {
  file: File;
  warehouseId?: string;
  closingId?: string | null;
  spId?: string | null;
  year: number;
  month: number;
  closingNo: 1 | 2;
  category: ArchiveCategory;
}): Promise<{ id: string; storageKey: string; folderPath: string }> {
  const arrayBuffer = await params.file.arrayBuffer();
  const checksumSha256 = await sha256HexBrowser(arrayBuffer);

  const presigned = await apiFetch<{
    uploadUrl: string;
    storageKey: string;
    folderPath: string;
    warehouseId: string;
  }>('/api/files', {
    method: 'POST',
    body: JSON.stringify({
      step: 'PRESIGN',
      warehouseId: params.warehouseId,
      closingId: params.closingId ?? null,
      spId: params.spId ?? null,
      year: params.year,
      month: params.month,
      closingNo: params.closingNo,
      category: params.category,
      fileName: params.file.name,
      mimeType: params.file.type || 'application/octet-stream',
      sizeBytes: params.file.size,
    }),
  });

  const putRes = await fetch(presigned.uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': params.file.type || 'application/octet-stream',
    },
    body: arrayBuffer,
  });

  if (!putRes.ok) {
    throw new Error('Gagal mengunggah objek file ke penyimpanan');
  }

  return apiFetch<{ id: string; storageKey: string; folderPath: string }>('/api/files', {
    method: 'POST',
    body: JSON.stringify({
      step: 'COMMIT',
      warehouseId: presigned.warehouseId,
      closingId: params.closingId ?? null,
      spId: params.spId ?? null,
      folderPath: presigned.folderPath,
      fileName: params.file.name,
      storageKey: presigned.storageKey,
      mimeType: params.file.type || 'application/octet-stream',
      sizeBytes: params.file.size,
      checksumSha256,
      category: params.category,
    }),
  });
}
