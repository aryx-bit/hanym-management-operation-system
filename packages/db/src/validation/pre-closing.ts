import { fromDbNumeric, type Rupiah, type SessionScope } from '@hanyym/domain';
import { sql } from 'drizzle-orm';
import { type DbTx, extractRows } from '../rls.js';

export type PreClosingIssueCode =
  | 'CN_DUPLICATE'
  | 'MINREF_SPLIT_MISMATCH'
  | 'PENDING_SP_OVERDUE_JB'
  | 'KASBON_CROSS_MONTH_INVALID'
  | 'INSTALLMENT_OVERPAYMENT'
  | 'SP_POTENTIAL_DUPLICATE'
  | 'OPNAME_MISSING_BERITA_ACARA';

export interface PreClosingIssue {
  code: PreClosingIssueCode;
  severity: 'BLOCKER' | 'WARNING';
  entity: 'sales_order' | 'cn_ledger' | 'minref_ledger' | 'kasbon' | 'stock_movement';
  entity_id: string;
  message: string;
  money_impact: Rupiah | null;
}

export async function assertNoDuplicateCn(
  tx: DbTx,
  closingId: string,
): Promise<PreClosingIssue[]> {
  const res = await tx.execute(sql`
    SELECT closing_id, sp_id, COUNT(*)::text AS n, SUM(amount)::text AS total
    FROM installment_and_cn_ledger
    WHERE closing_id = ${closingId}::uuid AND entry_type = 'CN'
    GROUP BY closing_id, sp_id
    HAVING COUNT(*) > 1
  `);
  const rows = extractRows<{ closing_id: string; sp_id: string; n: string; total: string }>(res);

  return rows.map((r) => ({
    code: 'CN_DUPLICATE',
    severity: 'BLOCKER',
    entity: 'cn_ledger',
    entity_id: r.sp_id,
    message: `SP ${r.sp_id} memiliki ${r.n} baris CN pada closing yang sama`,
    money_impact: fromDbNumeric(r.total),
  }));
}

export async function assertMinrefSplit(
  tx: DbTx,
  closingId: string,
): Promise<PreClosingIssue[]> {
  const res = await tx.execute(sql`
    SELECT m.id AS minref_id,
           m.amount::text AS amount,
           COALESCE(SUM(k.amount), 0)::text AS split_total,
           COUNT(k.id)::text AS partner_rows
    FROM installment_and_cn_ledger m
    LEFT JOIN kasbon_ledger k
      ON k.reference_type = 'MINREF'
     AND k.reference_id = m.id
     AND k.category = 'MINREF_SHARE'
    WHERE m.closing_id = ${closingId}::uuid AND m.entry_type = 'MINREF'
    GROUP BY m.id, m.amount
    HAVING COALESCE(SUM(k.amount), 0) <> m.amount
        OR COUNT(k.id) <> 2
  `);
  const rows = extractRows<{
    minref_id: string;
    amount: string;
    split_total: string;
    partner_rows: string;
  }>(res);

  return rows.map((r) => {
    const expected = fromDbNumeric(r.amount);
    const actual = fromDbNumeric(r.split_total);
    return {
      code: 'MINREF_SPLIT_MISMATCH',
      severity: 'BLOCKER',
      entity: 'minref_ledger',
      entity_id: r.minref_id,
      message: `MINREF ${expected.toString()} dibagi ${actual.toString()} pada ${r.partner_rows} baris (wajib 2 baris, total sama)`,
      money_impact: expected - actual,
    };
  });
}

export async function findOverduePendingUnits(
  tx: DbTx,
  scope: SessionScope,
  closingId: string,
): Promise<PreClosingIssue[]> {
  const scopeFilter =
    scope.role === 'OWNER'
      ? sql`TRUE`
      : sql`so.warehouse_id = ${scope.warehouseId}::uuid`;

  const res = await tx.execute(sql`
    SELECT so.id,
           so.customer_name,
           so.scheduled_jb_date::text AS scheduled_jb_date,
           so.total_value::text AS total_value
    FROM sales_orders so
    JOIN closing_periods cp ON cp.id = ${closingId}::uuid
    WHERE so.warehouse_id = cp.warehouse_id
      AND so.status = 'PENDING_SP'
      AND so.deleted_at IS NULL
      AND so.scheduled_jb_date < cp.period_end
      AND ${scopeFilter}
  `);
  const rows = extractRows<{
    id: string;
    customer_name: string;
    scheduled_jb_date: string;
    total_value: string;
  }>(res);

  return rows.map((r) => ({
    code: 'PENDING_SP_OVERDUE_JB',
    severity: 'BLOCKER',
    entity: 'sales_order',
    entity_id: r.id,
    message: `SP ${r.customer_name} masih PENDING_SP padahal jadwal JB ${r.scheduled_jb_date} sudah lewat akhir periode`,
    money_impact: fromDbNumeric(r.total_value),
  }));
}

export async function assertKasbonTarget(
  tx: DbTx,
  closingId: string,
): Promise<PreClosingIssue[]> {
  const res = await tx.execute(sql`
    SELECT k.id,
           k.entry_date::text AS entry_date,
           k.amount::text AS amount
    FROM kasbon_ledger k
    JOIN closing_periods cp ON cp.id = k.closing_id_target
    WHERE k.closing_id_target = ${closingId}::uuid
      AND date_trunc('month', k.entry_date) <> date_trunc('month', cp.period_end)
      AND (k.cross_month_reason IS NULL OR length(trim(k.cross_month_reason)) < 10)
  `);
  const rows = extractRows<{ id: string; entry_date: string; amount: string }>(res);

  return rows.map((r) => ({
    code: 'KASBON_CROSS_MONTH_INVALID',
    severity: 'BLOCKER',
    entity: 'kasbon',
    entity_id: r.id,
    message: `Kasbon tanggal ${r.entry_date} dipotong pada closing ${closingId} tanpa alasan lintas bulan minimal 10 karakter`,
    money_impact: fromDbNumeric(r.amount),
  }));
}

export async function assertInstallmentWithinRemaining(
  tx: DbTx,
  closingId: string,
): Promise<PreClosingIssue[]> {
  const res = await tx.execute(sql`
    WITH paid AS (
      SELECT sp_id, SUM(amount) AS total_paid
      FROM installment_and_cn_ledger
      WHERE entry_type = 'INSTALLMENT'
      GROUP BY sp_id
    ),
    cn AS (
      SELECT sp_id, SUM(amount) AS total_cn
      FROM installment_and_cn_ledger
      WHERE entry_type = 'CN'
      GROUP BY sp_id
    )
    SELECT so.id,
           so.customer_name,
           so.total_value::text AS total_value,
           COALESCE(p.total_paid, 0)::text AS paid,
           COALESCE(c.total_cn, 0)::text AS cn
    FROM sales_orders so
    JOIN closing_periods cp ON cp.id = ${closingId}::uuid
    LEFT JOIN paid p ON p.sp_id = so.id
    LEFT JOIN cn c ON c.sp_id = so.id
    WHERE so.warehouse_id = cp.warehouse_id
      AND so.deleted_at IS NULL
      AND so.order_date BETWEEN cp.period_start AND cp.period_end
      AND COALESCE(p.total_paid, 0) + COALESCE(c.total_cn, 0) > so.total_value
  `);
  const rows = extractRows<{
    id: string;
    customer_name: string;
    total_value: string;
    paid: string;
    cn: string;
  }>(res);

  return rows.map((r) => ({
    code: 'INSTALLMENT_OVERPAYMENT',
    severity: 'BLOCKER',
    entity: 'sales_order',
    entity_id: r.id,
    message: `SP ${r.customer_name}: akumulasi angsuran + CN melebihi nilai kontrak`,
    money_impact: fromDbNumeric(r.paid) + fromDbNumeric(r.cn) - fromDbNumeric(r.total_value),
  }));
}

export async function findPotentialDuplicateSp(
  tx: DbTx,
  closingId: string,
): Promise<PreClosingIssue[]> {
  const res = await tx.execute(sql`
    WITH period_sp AS (
      SELECT so.id,
             so.customer_name,
             lower(trim(so.customer_name)) AS norm_name,
             lower(trim(so.customer_address)) AS norm_addr,
             so.total_value
      FROM sales_orders so
      JOIN closing_periods cp ON cp.id = ${closingId}::uuid
      WHERE so.warehouse_id = cp.warehouse_id
        AND so.deleted_at IS NULL
        AND so.parent_sp_id IS NULL
        AND so.order_date BETWEEN cp.period_start AND cp.period_end
    ),
    dups AS (
      SELECT norm_name, norm_addr, total_value, COUNT(*) AS dup_count
      FROM period_sp
      GROUP BY norm_name, norm_addr, total_value
      HAVING COUNT(*) > 1
    )
    SELECT p.id, p.customer_name, p.total_value::text AS total_value, d.dup_count::text AS dup_count
    FROM period_sp p
    JOIN dups d
      ON d.norm_name = p.norm_name
     AND d.norm_addr = p.norm_addr
     AND d.total_value = p.total_value
  `);
  const rows = extractRows<{
    id: string;
    customer_name: string;
    total_value: string;
    dup_count: string;
  }>(res);

  return rows.map((r) => ({
    code: 'SP_POTENTIAL_DUPLICATE',
    severity: 'WARNING',
    entity: 'sales_order',
    entity_id: r.id,
    message: `Indikasi duplikasi SP non-RO atas nama ${r.customer_name} (${r.dup_count} entri identik)`,
    money_impact: fromDbNumeric(r.total_value),
  }));
}

export async function findUnreportedOpnameVariance(
  tx: DbTx,
  closingId: string,
): Promise<PreClosingIssue[]> {
  const res = await tx.execute(sql`
    SELECT m.id, m.qty
    FROM warehouse_stock_movements m
    JOIN closing_periods cp ON cp.id = ${closingId}::uuid
    WHERE m.warehouse_id = cp.warehouse_id
      AND m.movement_type = 'STOCK_OPNAME_ADJUST'
      AND m.movement_date::date BETWEEN cp.period_start AND cp.period_end
      AND (m.photo_url IS NULL OR trim(m.photo_url) = '')
  `);
  const rows = extractRows<{ id: string; qty: number }>(res);

  return rows.map((r) => ({
    code: 'OPNAME_MISSING_BERITA_ACARA',
    severity: 'BLOCKER',
    entity: 'stock_movement',
    entity_id: r.id,
    message: `Penyesuaian stock opname (${r.qty} unit) belum memiliki lampiran Berita Acara`,
    money_impact: null,
  }));
}

export async function runPreClosingValidation(
  tx: DbTx,
  scope: SessionScope,
  closingId: string,
): Promise<PreClosingIssue[]> {
  // PGlite single-connection transactions execute sequentially within a tx
  const cn = await assertNoDuplicateCn(tx, closingId);
  const minref = await assertMinrefSplit(tx, closingId);
  const pending = await findOverduePendingUnits(tx, scope, closingId);
  const kasbon = await assertKasbonTarget(tx, closingId);
  const overpay = await assertInstallmentWithinRemaining(tx, closingId);
  const dupSp = await findPotentialDuplicateSp(tx, closingId);
  const opname = await findUnreportedOpnameVariance(tx, closingId);

  return [...cn, ...minref, ...pending, ...kasbon, ...overpay, ...dupSp, ...opname];
}
