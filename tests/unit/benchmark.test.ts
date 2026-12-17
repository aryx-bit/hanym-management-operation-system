import { describe, expect, it } from 'vitest';
import {
  assertDemonstratorCancelWindow,
  assertKasbonApprovalAuthority,
  assertTransition,
  assertWarehouseAccess,
  buildInstallmentSchedule,
  buildKasbonInstallmentAmounts,
  CLOSING_TRANSITIONS,
  computeCnAmount,
  computeCreditToCashConversion,
  computePayroll,
  computeSalesOrderTotals,
  computeSouvenirTriggerIndex,
  incentivePerPartner,
  SP_TRANSITIONS,
  splitMinref5050,
  toRupiah,
  validateKasbonEntry,
} from '@hanyym/domain';

const rp = (n: number) => BigInt(n);

describe('Benchmark Resmi Closing 30 November (02-KONTRAK-FORMULA-FINANSIAL)', () => {
  it('Closing 1 — Value Bersih & Insentif per partner', () => {
    const gross = rp(188_800_000);
    const cn = rp(17_920_000);
    expect(gross - cn).toBe(rp(170_880_000));
    expect(incentivePerPartner(rp(170_880_000))).toBe(rp(17_942_400));
  });

  it('Closing 1 — Gaji Bersih Asep (DEFISIT & carry-over keluar)', () => {
    const r = computePayroll({
      grossValue: rp(188_800_000),
      cnTotal: rp(17_920_000),
      minrefTotal: rp(0),
      kasbonOps: rp(1_825_000),
      kasbonTunai: rp(15_920_000),
      kasbonBarang: rp(10_715_000),
      carryoverIn: rp(0),
      partnerCount: 2n,
    });
    expect(r.netValue).toBe(rp(170_880_000));
    expect(r.incentivePerPartner).toBe(rp(17_942_400));
    expect(r.kasbonTotal).toBe(rp(28_460_000));
    expect(r.netSalary).toBe(rp(-10_517_600));
    expect(r.transferAmount).toBe(rp(0));
    expect(r.carryoverOut).toBe(rp(-10_517_600));
    expect(r.status).toBe('DEFISIT');
  });

  it('Closing 1 — Gaji Bersih Bu Sri (Positif)', () => {
    const r = computePayroll({
      grossValue: rp(188_800_000),
      cnTotal: rp(17_920_000),
      minrefTotal: rp(0),
      kasbonOps: rp(1_600_000),
      kasbonTunai: rp(5_740_000),
      kasbonBarang: rp(90_000),
      carryoverIn: rp(0),
      partnerCount: 2n,
    });
    expect(r.kasbonTotal).toBe(rp(7_430_000));
    expect(r.netSalary).toBe(rp(10_512_400));
    expect(r.transferAmount).toBe(rp(10_512_400));
    expect(r.carryoverOut).toBe(rp(0));
    expect(r.status).toBe('LOCKED');
  });

  it('Closing 2 — Value Bersih & Insentif per partner', () => {
    expect(rp(77_200_000) - rp(700_000)).toBe(rp(76_500_000));
    expect(incentivePerPartner(rp(76_500_000))).toBe(rp(8_032_500));
  });

  it('Closing 2 — Gaji Asep sebelum & setelah carry-over (-4.296.100)', () => {
    const beforeCarry = computePayroll({
      grossValue: rp(77_200_000),
      cnTotal: rp(700_000),
      minrefTotal: rp(0),
      kasbonOps: rp(575_000),
      kasbonTunai: rp(695_000),
      kasbonBarang: rp(541_000),
      carryoverIn: rp(0),
      partnerCount: 2n,
    });
    expect(beforeCarry.netSalary).toBe(rp(6_221_500));

    const afterCarry = computePayroll({
      grossValue: rp(77_200_000),
      cnTotal: rp(700_000),
      minrefTotal: rp(0),
      kasbonOps: rp(575_000),
      kasbonTunai: rp(695_000),
      kasbonBarang: rp(541_000),
      carryoverIn: rp(-10_517_600),
      partnerCount: 2n,
    });
    expect(afterCarry.kasbonTotal).toBe(rp(1_811_000));
    expect(afterCarry.netSalary).toBe(rp(-4_296_100));
    expect(afterCarry.transferAmount).toBe(rp(0));
    expect(afterCarry.carryoverOut).toBe(rp(-4_296_100));
    expect(afterCarry.status).toBe('DEFISIT');
  });

  it('Closing 2 — Gaji Bu Sri & Total Gabungan C1+C2 (17.949.900)', () => {
    const c1 = rp(10_512_400);
    const c2 = computePayroll({
      grossValue: rp(77_200_000),
      cnTotal: rp(700_000),
      minrefTotal: rp(0),
      kasbonOps: rp(550_000),
      kasbonTunai: rp(45_000),
      kasbonBarang: rp(0),
      carryoverIn: rp(0),
      partnerCount: 2n,
    });
    expect(c2.kasbonTotal).toBe(rp(595_000));
    expect(c2.netSalary).toBe(rp(7_437_500));
    expect(c1 + c2.netSalary).toBe(rp(17_949_900));
  });

  it('Test Case 3 — Koreksi duplikasi CN SP 6870 sebesar Rp1.260.000', () => {
    const cnCorrected = rp(17_920_000) - rp(1_260_000);
    expect(cnCorrected).toBe(rp(16_660_000));
    const netCorrected = rp(188_800_000) - cnCorrected;
    expect(netCorrected).toBe(rp(172_140_000));

    const newIncentive = incentivePerPartner(netCorrected);
    expect(newIncentive).toBe(rp(18_074_700));
    expect(newIncentive - rp(17_942_400)).toBe(rp(132_300));

    const c1Asep = computePayroll({
      grossValue: rp(188_800_000),
      cnTotal: cnCorrected,
      minrefTotal: rp(0),
      kasbonOps: rp(1_825_000),
      kasbonTunai: rp(15_920_000),
      kasbonBarang: rp(10_715_000),
      carryoverIn: rp(0),
    });
    const c2Asep = computePayroll({
      grossValue: rp(77_200_000),
      cnTotal: rp(700_000),
      minrefTotal: rp(0),
      kasbonOps: rp(575_000),
      kasbonTunai: rp(695_000),
      kasbonBarang: rp(541_000),
      carryoverIn: c1Asep.carryoverOut,
    });
    expect(c2Asep.netSalary).toBe(rp(-4_163_800));

    const c1Sri = computePayroll({
      grossValue: rp(188_800_000),
      cnTotal: cnCorrected,
      minrefTotal: rp(0),
      kasbonOps: rp(1_600_000),
      kasbonTunai: rp(5_740_000),
      kasbonBarang: rp(90_000),
      carryoverIn: rp(0),
    });
    expect(c1Sri.netSalary + rp(7_437_500)).toBe(rp(18_082_200));
  });
});

describe('Matriks Uji Tambahan Domain (CN, MINREF, SP, Kasbon, RBAC, State Machine)', () => {
  it('Menolak value bersih negatif (PAYROLL_NEGATIVE_INCENTIVE)', () => {
    expect(() => incentivePerPartner(rp(-1))).toThrowError(/Value bersih periode negatif/);
  });

  it('Menolak input uang float/desimal (MONEY_NOT_INTEGER)', () => {
    expect(() => toRupiah(140000.5)).toThrowError(/bilangan bulat/);
    expect(() => toRupiah('140000.25')).toThrowError(/Format rupiah tidak valid/);
  });

  it('Formula CN dan split MINREF 50:50 genap & ganjil', () => {
    expect(
      computeCnAmount({ totalValue: rp(16_800_000), totalInstallmentsPaid: rp(4_200_000) }),
    ).toBe(rp(12_600_000));

    expect(splitMinref5050(rp(480_000))).toEqual({
      boxerShare: rp(240_000),
      demonstratorShare: rp(240_000),
    });

    expect(splitMinref5050(rp(481_000))).toEqual({
      boxerShare: rp(240_500),
      demonstratorShare: rp(240_500),
    });

    expect(splitMinref5050(rp(480_001))).toEqual({
      boxerShare: rp(240_001),
      demonstratorShare: rp(240_000),
    });
  });

  it('Konversi Kredit -> Cash Tempo (kasus Nurhasanah Closing 2)', () => {
    const conv = computeCreditToCashConversion({
      oldTotalValue: rp(77_600_000),
      discountAmount: rp(400_000),
      hasInstallments: false,
      targetType: 'CASH_TEMPO',
    });
    expect(conv.newTotalValue).toBe(rp(77_200_000));
    expect(conv.newTenor).toBe(1);
  });

  it('Kalkulasi SP 12 unit @140rb x 10 bulan & penjadwalan PJT akhir bulan (clamped)', () => {
    const sp = computeSalesOrderTotals({
      spType: 'CREDIT',
      tenor: 10,
      lines: [
        {
          productId: 'prod-ungu',
          variant: 'UNGU',
          qtyUnit: 12,
          priceTier: 'STANDARD_140K',
        },
      ],
    });
    expect(sp.monthlyInstallment).toBe(rp(1_680_000));
    expect(sp.totalValue).toBe(rp(16_800_000));

    const sched = buildInstallmentSchedule('2026-01-31', sp.monthlyInstallment, 3);
    expect(sched.map((s) => s.dueDate)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('Cicilan aset kasbon Bu Sri 10 juta / 10 periode & validasi kasbon lintas bulan', () => {
    const plans = buildKasbonInstallmentAmounts(rp(10_000_000), 10);
    expect(plans).toHaveLength(10);
    expect(plans.every((a) => a === rp(1_000_000))).toBe(true);

    expect(() =>
      validateKasbonEntry({
        lane: 'KASBON_TUNAI',
        amount: rp(7_700_000),
        entryDate: '2026-11-28',
        closingIdTarget: 'closing-dec-1',
        targetPeriodEnd: '2026-12-15',
        crossMonthReason: '',
      }),
    ).toThrowError(/alasan minimal 10 karakter/);
  });

  it('Carry-over berantai 3 periode terakumulasi tepat', () => {
    const p1 = computePayroll({
      grossValue: rp(10_000_000),
      cnTotal: 0n,
      minrefTotal: 0n,
      kasbonOps: rp(2_000_000),
      kasbonTunai: 0n,
      kasbonBarang: 0n,
      carryoverIn: 0n,
    });
    // I = 1.050.000 - 2.000.000 = -950.000
    expect(p1.carryoverOut).toBe(rp(-950_000));

    const p2 = computePayroll({
      grossValue: rp(10_000_000),
      cnTotal: 0n,
      minrefTotal: 0n,
      kasbonOps: rp(500_000),
      kasbonTunai: 0n,
      kasbonBarang: 0n,
      carryoverIn: p1.carryoverOut,
    });
    // I = 1.050.000 - 950.000 - 500.000 = -400.000
    expect(p2.carryoverOut).toBe(rp(-400_000));

    const p3 = computePayroll({
      grossValue: rp(20_000_000),
      cnTotal: 0n,
      minrefTotal: 0n,
      kasbonOps: rp(100_000),
      kasbonTunai: 0n,
      kasbonBarang: 0n,
      carryoverIn: p2.carryoverOut,
    });
    // I = 2.100.000 - 400.000 - 100.000 = 1.600.000
    expect(p3.netSalary).toBe(rp(1_600_000));
    expect(p3.carryoverOut).toBe(0n);
  });

  it('Penegakan RBAC, batas H-2 pembatalan slot, state machine, dan siklus suvenir 200 unit', () => {
    expect(() =>
      assertWarehouseAccess({ userId: 'u1', role: 'BOXER', warehouseId: 'wh-a' }, 'wh-b'),
    ).toThrowError(/Data tidak ditemukan/);

    expect(() =>
      assertKasbonApprovalAuthority(
        { userId: 'u-adm', role: 'ADMIN', warehouseId: 'wh-a' },
        rp(7_500_000),
      ),
    ).toThrowError(/OWNER/);

    expect(() =>
      assertDemonstratorCancelWindow(
        new Date('2026-12-04T09:01:00Z'),
        new Date('2026-12-04T10:00:00Z'),
      ),
    ).toThrowError(/2 jam/);

    expect(() => assertTransition(SP_TRANSITIONS, 'PENDING_SP', 'ACTIVE')).toThrowError();
    expect(() => assertTransition(CLOSING_TRANSITIONS, 'OPEN', 'LOCKED')).toThrowError(/REVIEW/);

    expect(computeSouvenirTriggerIndex(199)).toBe(0);
    expect(computeSouvenirTriggerIndex(200)).toBe(1);
    expect(computeSouvenirTriggerIndex(400)).toBe(2);
  });
});
