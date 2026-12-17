import { and, eq, idempotencyKeys, withScopedTx } from '@hanyym/db';
import type { DbConnectionHandle, TxIsolation } from '@hanyym/db';
import {
  ConflictError,
  DomainError,
  type SessionScope,
  ValidationError,
} from '@hanyym/domain';
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

export function serializeData<T>(data: T): unknown {
  return JSON.parse(
    JSON.stringify(data, (_key, val: unknown) =>
      typeof val === 'bigint' ? val.toString() : val,
    ),
  );
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(serializeData(data), { status });
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof DomainError) {
    return NextResponse.json(error.toJSON(), { status: error.statusCode });
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
          details: { issues: error.issues },
        },
      },
      { status: 422 },
    );
  }

  let msg = error instanceof Error ? error.message : String(error);
  if (error instanceof Error && error.cause instanceof Error) {
    msg = `${msg} | ${error.cause.message}`;
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      {
        error: {
          code: 'INVALID_JSON',
          message: 'Format permintaan tidak valid',
          details: {},
        },
      },
      { status: 400 },
    );
  }

  if (msg.includes('uq_cn_once_per_sp_per_closing')) {
    const e = new ConflictError('CN_DUPLICATE', 'SP sudah memiliki entri CN pada periode closing ini');
    return NextResponse.json(e.toJSON(), { status: 409 });
  }
  if (msg.includes('uq_minref_once_per_sp_per_closing')) {
    const e = new ConflictError('MINREF_DUPLICATE', 'SP sudah memiliki entri MINREF pada periode closing ini');
    return NextResponse.json(e.toJSON(), { status: 409 });
  }
  if (msg.includes('CLOSING_LOCKED')) {
    const e = new ConflictError('CLOSING_LOCKED', 'Periode closing sudah LOCKED dan tidak dapat dimutasi');
    return NextResponse.json(e.toJSON(), { status: 409 });
  }
  if (msg.includes('PAYROLL_SNAPSHOT_IMMUTABLE')) {
    const e = new ConflictError('PAYROLL_ALREADY_LOCKED', 'Snapshot payroll terkunci dan bersifat immutable');
    return NextResponse.json(e.toJSON(), { status: 409 });
  }
  if (msg.includes('MINREF_SPLIT_MISMATCH')) {
    const e = new ValidationError('MINREF_SPLIT_MISMATCH', 'Pembagian MINREF wajib 50:50 ke 2 partner');
    return NextResponse.json(e.toJSON(), { status: 422 });
  }
  if (msg.includes('KASBON_CROSS_MONTH_REASON_REQUIRED')) {
    const e = new ValidationError('KASBON_CROSS_MONTH_INVALID', 'Kasbon lintas bulan wajib menyertakan alasan >= 10 karakter');
    return NextResponse.json(e.toJSON(), { status: 422 });
  }

  console.error('[api-error]', error);
  return NextResponse.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Terjadi kesalahan internal server',
        details: {},
      },
    },
    { status: 500 },
  );
}

export function requireIdempotencyKey(req: Request): string {
  const key = req.headers.get('idempotency-key')?.trim();
  if (!key || !/^[\x21-\x7e]{8,128}$/.test(key)) {
    throw new ValidationError(
      'IDEMPOTENCY_KEY_REQUIRED',
      'Header Idempotency-Key wajib berisi 8–128 karakter ASCII yang dapat dicetak',
    );
  }
  return key;
}

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, canonicalizeJson(nested)]),
    );
  }
  return value;
}

export function createRequestFingerprint(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalizeJson(value)))
    .digest('hex');
}

export async function runIdempotentMutation(
  scope: SessionScope,
  endpoint: string,
  idempotencyKey: string,
  requestHash: string,
  executeFn: () => Promise<unknown>,
  successStatus = 201,
  options?: { handle?: DbConnectionHandle; isolationLevel?: TxIsolation },
): Promise<{ cached: boolean; body: unknown; status: number }> {
  const predicate = and(
    eq(idempotencyKeys.actorId, scope.userId),
    eq(idempotencyKeys.endpoint, endpoint),
    eq(idempotencyKeys.key, idempotencyKey),
  );
  return withScopedTx(
    scope,
    async (tx) => {
      // Claim, business mutation, and response cache share one database
      // transaction. A duplicate INSERT waits for the claimant to commit, then
      // either replays its stored response or claims the key if it rolled back.
      const claim = await tx
        .insert(idempotencyKeys)
        .values({
          key: idempotencyKey,
          actorId: scope.userId,
          endpoint,
          requestHash,
          responseStatus: 200,
          responseBody: {},
        })
        .onConflictDoNothing()
        .returning({ id: idempotencyKeys.id });

      if (claim.length === 0) {
        const rows = await tx
          .select()
          .from(idempotencyKeys)
          .where(predicate)
          .limit(1);
        const existing = rows[0];
        if (!existing) {
          throw new ConflictError(
            'IDEMPOTENCY_RETRY',
            'Permintaan belum dapat dipastikan. Silakan ulangi sesaat lagi dengan kunci yang sama.',
          );
        }
        if (existing.requestHash && existing.requestHash !== requestHash) {
          throw new ConflictError(
            'IDEMPOTENCY_KEY_REUSED',
            'Idempotency-Key tidak dapat digunakan kembali untuk isi permintaan yang berbeda.',
          );
        }
        if (existing.responseStatus === 102) {
          throw new ConflictError(
            'IDEMPOTENCY_IN_PROGRESS',
            'Permintaan dengan kunci ini masih diproses. Coba kembali sesaat lagi.',
          );
        }
        return {
          cached: true,
          body: existing.responseBody,
          status: existing.responseStatus,
        };
      }

      const result = await executeFn();
      const serialized = serializeData(result) as Record<string, unknown>;
      await tx
        .update(idempotencyKeys)
        .set({
          requestHash,
          responseStatus: successStatus,
          responseBody: serialized,
        })
        .where(predicate);

      return {
        cached: false,
        body: serialized,
        status: successStatus,
      };
    },
    { handle: options?.handle, isolationLevel: options?.isolationLevel },
  );
}
