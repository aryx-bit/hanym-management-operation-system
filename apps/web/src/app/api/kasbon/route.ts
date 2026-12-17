import { KASBON_LANES } from '@hanyym/domain';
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
  approveOrRejectKasbon,
  createKasbonEntry,
  createKasbonInstallmentPlan,
  listKasbonEntries,
  reviseKasbonEntry,
} from '@/server/services/kasbon.service';

const PostKasbonSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('ENTRY'),
    warehouseId: z.string().uuid().optional(),
    userId: z.string().uuid().optional(),
    partnerTeamId: z.string().uuid().optional(),
    closingIdTarget: z.string().uuid(),
    lane: z.enum(KASBON_LANES),
    category: z.string().min(2),
    description: z.string().min(2),
    amount: z.union([z.string(), z.number().int()]),
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    crossMonthReason: z.string().nullable().optional(),
    receiptUrl: z.string().nullable().optional(),
  }),
  z.object({
    kind: z.literal('PLAN'),
    userId: z.string().uuid(),
    title: z.string().min(3),
    totalAmount: z.union([z.string(), z.number().int()]),
    periods: z.number().int().min(2).max(24),
    startClosingId: z.string().uuid(),
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
]);

const PatchKasbonSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('DECIDE'),
    kasbonId: z.string().uuid(),
    decision: z.enum(['APPROVED', 'REJECTED']),
  }),
  z.object({
    action: z.literal('REVISE'),
    kasbonId: z.string().uuid(),
    amount: z.union([z.string(), z.number().int()]),
    description: z.string().optional(),
    closingIdTarget: z.string().uuid().optional(),
    crossMonthReason: z.string().nullable().optional(),
    reason: z.string().min(5),
  }),
]);

export async function GET() {
  try {
    const scope = await requireSessionUser();
    const data = await listKasbonEntries(scope);
    return jsonOk(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const scope = await requireSessionUser();
    const idemKey = requireIdempotencyKey(req);
    const body = PostKasbonSchema.parse(await req.json());

    const outcome = await runIdempotentMutation(
      scope,
      `POST:/api/kasbon:${body.kind}`,
      idemKey,
      createRequestFingerprint(body),
      async (): Promise<unknown> =>
        body.kind === 'ENTRY'
          ? createKasbonEntry(scope, body)
          : createKasbonInstallmentPlan(scope, body),
    );
    return NextResponse.json(outcome.body, { status: outcome.status });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const scope = await requireSessionUser();
    const idemKey = requireIdempotencyKey(req);
    const body = PatchKasbonSchema.parse(await req.json());
    const outcome = await runIdempotentMutation(
      scope,
      `PATCH:/api/kasbon:${body.action}`,
      idemKey,
      createRequestFingerprint(body),
      async (): Promise<unknown> =>
        body.action === 'DECIDE'
          ? approveOrRejectKasbon(scope, body.kasbonId, body.decision)
          : reviseKasbonEntry(scope, body.kasbonId, body),
      200,
    );
    return jsonOk(outcome.body, outcome.status);
  } catch (err) {
    return handleApiError(err);
  }
}
