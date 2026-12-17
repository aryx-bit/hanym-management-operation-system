import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireSessionUser } from '@/server/auth';
import {
  handleApiError,
  jsonOk,
  createRequestFingerprint,
  requireIdempotencyKey,
  runIdempotentMutation,
} from '@/server/http';
import {
  createCnEntry,
  createMinrefEntry,
  createOwnerWriteOff,
  listOverdueHorizontalLedger,
  recordCollectionFollowup,
  recordInstallmentPayment,
} from '@/server/services/installment-cn.service';

const LedgerMutationSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('INSTALLMENT'),
    spId: z.string().uuid(),
    closingId: z.string().uuid(),
    periodNo: z.number().int().min(1).max(10),
    amount: z.union([z.string(), z.number().int()]),
    entryDate: z.string().optional(),
    earlyPayoff: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('CN'),
    spId: z.string().uuid(),
    closingId: z.string().uuid(),
    amount: z.union([z.string(), z.number().int()]).optional(),
    reason: z.string().min(5),
    entryDate: z.string().optional(),
  }),
  z.object({
    kind: z.literal('MINREF'),
    spId: z.string().uuid(),
    closingId: z.string().uuid(),
    amount: z.union([z.string(), z.number().int()]),
    reason: z.string().min(3),
    entryDate: z.string().optional(),
    crossMonthReason: z.string().optional(),
  }),
  z.object({
    kind: z.literal('WRITE_OFF'),
    spId: z.string().uuid(),
    closingId: z.string().uuid(),
    reason: z.string().min(5),
  }),
  z.object({
    kind: z.literal('FOLLOWUP'),
    spId: z.string().uuid(),
    followupDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    method: z.enum(['PHONE', 'VISIT', 'LETTER', 'LEGAL']),
    result: z.string().min(3),
    nextActionDate: z.string().nullable().optional(),
  }),
]);

export async function GET() {
  try {
    const scope = await requireSessionUser();
    const horizontal = await listOverdueHorizontalLedger(scope);
    return jsonOk({ horizontal });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const scope = await requireSessionUser();
    const idemKey = requireIdempotencyKey(req);
    const body = LedgerMutationSchema.parse(await req.json());

    const outcome = await runIdempotentMutation(
      scope,
      `POST:/api/installments:${body.kind}`,
      idemKey,
      createRequestFingerprint(body),
      async (): Promise<unknown> => {
        if (body.kind === 'INSTALLMENT') return recordInstallmentPayment(scope, body);
        if (body.kind === 'CN') return createCnEntry(scope, body);
        if (body.kind === 'MINREF') return createMinrefEntry(scope, body);
        if (body.kind === 'WRITE_OFF') return createOwnerWriteOff(scope, body);
        return recordCollectionFollowup(scope, body);
      },
    );

    return NextResponse.json(outcome.body, { status: outcome.status });
  } catch (err) {
    return handleApiError(err);
  }
}
