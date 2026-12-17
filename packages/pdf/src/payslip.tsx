import { createHash } from 'node:crypto';
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from '@react-pdf/renderer';
import { formatRupiah, type Rupiah } from '@hanyym/domain';
import React from 'react';

export interface PayslipDocumentInput {
  snapshotId: string;
  warehouseCode: string;
  warehouseName: string;
  year: number;
  month: number;
  closingNo: 1 | 2;
  userFullName: string;
  userRole: string;
  partnerTeamLabel: string;
  grossValue: Rupiah;
  cnTotal: Rupiah;
  minrefTotal: Rupiah;
  netValue: Rupiah;
  incentivePerPartner: Rupiah;
  kasbonOps: Rupiah;
  kasbonTunai: Rupiah;
  kasbonBarang: Rupiah;
  kasbonTotal: Rupiah;
  carryoverIn: Rupiah;
  netSalary: Rupiah;
  carryoverOut: Rupiah;
  status: 'LOCKED' | 'DEFISIT';
  lockedAtIso: string;
}

const styles = StyleSheet.create({
  page: {
    padding: 36,
    fontSize: 10,
    fontFamily: 'Helvetica',
    color: '#0f172a',
  },
  header: {
    borderBottomWidth: 2,
    borderBottomColor: '#0f172a',
    paddingBottom: 12,
    marginBottom: 16,
  },
  brand: {
    fontSize: 16,
    fontFamily: 'Helvetica-Bold',
  },
  subtitle: {
    fontSize: 10,
    color: '#475569',
    marginTop: 4,
  },
  section: {
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    backgroundColor: '#f1f5f9',
    padding: 6,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: '#e2e8f0',
  },
  boldRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    fontFamily: 'Helvetica-Bold',
  },
  statusBox: {
    marginTop: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#0f172a',
    backgroundColor: '#f8fafc',
  },
  footer: {
    marginTop: 24,
    fontSize: 8,
    color: '#64748b',
  },
});

function buildPayslipPdfDocument(data: PayslipDocumentInput, contentHash: string) {
  const transferAmount = data.netSalary > 0n ? data.netSalary : 0n;
  const periodLabel = `Closing ${data.closingNo} — Bulan ${String(data.month).padStart(2, '0')}/${data.year}`;

  return (
    <Document title={`Slip Gaji ${data.userFullName} ${periodLabel}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.brand}>HANYYM MANAGEMENT OPERATION SYSTEM</Text>
          <Text style={styles.subtitle}>
            SLIP GAJI RESMI TERKUNCI (IMMUTABLE) · Gudang {data.warehouseCode} ({data.warehouseName})
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>1. Identitas Partner & Periode</Text>
          <View style={styles.row}>
            <Text>Nama Partner / Peran</Text>
            <Text>
              {data.userFullName} ({data.userRole})
            </Text>
          </View>
          <View style={styles.row}>
            <Text>Pasangan Tim</Text>
            <Text>{data.partnerTeamLabel}</Text>
          </View>
          <View style={styles.row}>
            <Text>Periode Tutup Buku</Text>
            <Text>{periodLabel}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>2. Perhitungan Value & Insentif Tim (21% / 2)</Text>
          <View style={styles.row}>
            <Text>Value Kotor Tim</Text>
            <Text>{formatRupiah(data.grossValue)}</Text>
          </View>
          <View style={styles.row}>
            <Text>Potongan CN (Cancel / Macet)</Text>
            <Text>- {formatRupiah(data.cnTotal)}</Text>
          </View>
          <View style={styles.row}>
            <Text>Potongan MINREF</Text>
            <Text>- {formatRupiah(data.minrefTotal)}</Text>
          </View>
          <View style={styles.boldRow}>
            <Text>Value Bersih Tim</Text>
            <Text>{formatRupiah(data.netValue)}</Text>
          </View>
          <View style={styles.boldRow}>
            <Text>Insentif Bersih per Partner (10,5%)</Text>
            <Text>{formatRupiah(data.incentivePerPartner)}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>3. Potongan Kasbon 3 Lajur & Carry-Over</Text>
          <View style={styles.row}>
            <Text>Lajur 1 — Operasional (OPS)</Text>
            <Text>- {formatRupiah(data.kasbonOps)}</Text>
          </View>
          <View style={styles.row}>
            <Text>Lajur 2 — Kasbon Tunai & Cicilan Aset</Text>
            <Text>- {formatRupiah(data.kasbonTunai)}</Text>
          </View>
          <View style={styles.row}>
            <Text>Lajur 3 — Kasbon Barang & Porsi MINREF 50%</Text>
            <Text>- {formatRupiah(data.kasbonBarang)}</Text>
          </View>
          <View style={styles.boldRow}>
            <Text>Total Kasbon Periode</Text>
            <Text>- {formatRupiah(data.kasbonTotal)}</Text>
          </View>
          <View style={styles.row}>
            <Text>Carry-Over Defisit Masuk</Text>
            <Text>{formatRupiah(data.carryoverIn)}</Text>
          </View>
        </View>

        <View style={styles.statusBox}>
          <View style={styles.boldRow}>
            <Text>Gaji Bersih Akhir</Text>
            <Text>{formatRupiah(data.netSalary)}</Text>
          </View>
          <View style={styles.boldRow}>
            <Text>Status Slip</Text>
            <Text>{data.status === 'DEFISIT' ? 'DEFISIT / MINUS (CARRY-OVER)' : 'LOCKED (DIBAYARKAN)'}</Text>
          </View>
          <View style={styles.boldRow}>
            <Text>Nominal Transfer Bank</Text>
            <Text>{formatRupiah(transferAmount)}</Text>
          </View>
          <View style={styles.row}>
            <Text>Carry-Over ke Periode Berikutnya</Text>
            <Text>{formatRupiah(data.carryoverOut)}</Text>
          </View>
        </View>

        <View style={styles.footer}>
          <Text>Snapshot ID: {data.snapshotId}</Text>
          <Text>Dikunci pada: {data.lockedAtIso}</Text>
          <Text>Verification Hash (Payload SHA-256): {contentHash}</Text>
        </View>
      </Page>
    </Document>
  );
}

export async function renderPayslipPdf(
  input: PayslipDocumentInput,
): Promise<{ buffer: Buffer; checksumSha256: string }> {
  const canonicalPayload = JSON.stringify({
    snapshotId: input.snapshotId,
    warehouseCode: input.warehouseCode,
    year: input.year,
    month: input.month,
    closingNo: input.closingNo,
    netValue: input.netValue.toString(),
    incentivePerPartner: input.incentivePerPartner.toString(),
    kasbonTotal: input.kasbonTotal.toString(),
    carryoverIn: input.carryoverIn.toString(),
    netSalary: input.netSalary.toString(),
    carryoverOut: input.carryoverOut.toString(),
    status: input.status,
  });
  const contentHash = createHash('sha256').update(canonicalPayload).digest('hex');

  const element = buildPayslipPdfDocument(input, contentHash);
  const buffer = await renderToBuffer(element);
  const checksumSha256 = createHash('sha256').update(buffer).digest('hex');
  return { buffer, checksumSha256 };
}
