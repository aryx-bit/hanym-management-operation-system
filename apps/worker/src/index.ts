import 'dotenv/config';
import { CreateBucketCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  and,
  archiveFiles,
  closingPeriods,
  eq,
  inArray,
  isNull,
  partnerTeams,
  payrollClosingSnapshots,
  users,
  warehouses,
  withSystemTx,
} from '@hanyym/db';
import { buildClosingArchiveRoot, buildPayslipFileName } from '@hanyym/domain';
import { renderPayslipPdf } from '@hanyym/pdf';

function createS3Client(): S3Client {
  return new S3Client({
    region: process.env.S3_REGION ?? 'auto',
    endpoint: process.env.S3_ENDPOINT ?? 'http://127.0.0.1:9009',
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? 'hanyym_minio',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? 'hanyym_minio_secret_pw',
    },
  });
}

async function ensureBucket(s3: S3Client, bucket: string): Promise<void> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  }
}

export async function processPendingPayslipPdfs(): Promise<number> {
  const s3 = createS3Client();
  const bucket = process.env.S3_BUCKET_NAME ?? 'hanyym-archive';
  await ensureBucket(s3, bucket);

  return withSystemTx(async (tx) => {
    const pending = await tx
      .select({
        snapshot: payrollClosingSnapshots,
        period: closingPeriods,
        warehouse: warehouses,
        user: users,
        team: partnerTeams,
      })
      .from(payrollClosingSnapshots)
      .innerJoin(closingPeriods, eq(closingPeriods.id, payrollClosingSnapshots.closingId))
      .innerJoin(warehouses, eq(warehouses.id, payrollClosingSnapshots.warehouseId))
      .innerJoin(users, eq(users.id, payrollClosingSnapshots.userId))
      .innerJoin(partnerTeams, eq(partnerTeams.id, payrollClosingSnapshots.partnerTeamId))
      .where(
        and(
          inArray(payrollClosingSnapshots.status, ['LOCKED', 'DEFISIT']),
          isNull(payrollClosingSnapshots.pdfUrl),
        ),
      )
      .limit(20);

    let generated = 0;
    for (const row of pending) {
      const closingNo = (row.period.closingNo === 1 ? 1 : 2) as 1 | 2;
      const status = (row.snapshot.status === 'DEFISIT' ? 'DEFISIT' : 'LOCKED') as 'LOCKED' | 'DEFISIT';

      const { buffer, checksumSha256 } = await renderPayslipPdf({
        snapshotId: row.snapshot.id,
        warehouseCode: row.warehouse.code,
        warehouseName: row.warehouse.name,
        year: row.period.year,
        month: row.period.month,
        closingNo,
        userFullName: row.user.fullName,
        userRole: row.user.role,
        partnerTeamLabel: row.team.label,
        grossValue: row.snapshot.grossValue,
        cnTotal: row.snapshot.cnTotal,
        minrefTotal: row.snapshot.minrefTotal,
        netValue: row.snapshot.netValue,
        incentivePerPartner: row.snapshot.incentivePerPartner,
        kasbonOps: row.snapshot.kasbonOps,
        kasbonTunai: row.snapshot.kasbonTunai,
        kasbonBarang: row.snapshot.kasbonBarang,
        kasbonTotal: row.snapshot.kasbonTotal,
        carryoverIn: row.snapshot.carryoverIn,
        netSalary: row.snapshot.netSalary,
        carryoverOut: row.snapshot.carryoverOut,
        status,
        lockedAtIso: (row.snapshot.lockedAt ?? new Date()).toISOString(),
      });

      const rootFolder = buildClosingArchiveRoot(
        row.warehouse.code,
        row.period.year,
        row.period.month,
        closingNo,
      );
      const folderPath = `${rootFolder}/05-Slip-Gaji-Terkunci`;
      const fileName = buildPayslipFileName(
        row.user.id,
        row.period.year,
        row.period.month,
        closingNo,
      );
      const storageKey = `${folderPath.replace(/^\//, '')}/${fileName}`;

      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: storageKey,
          Body: buffer,
          ContentType: 'application/pdf',
          ChecksumSHA256: Buffer.from(checksumSha256, 'hex').toString('base64'),
        }),
      );

      const [archived] = await tx
        .insert(archiveFiles)
        .values({
          warehouseId: row.warehouse.id,
          closingId: row.period.id,
          spId: null,
          folderPath,
          fileName,
          storageKey,
          mimeType: 'application/pdf',
          sizeBytes: buffer.byteLength,
          checksumSha256,
          category: 'SLIP_GAJI',
          uploadedBy: row.snapshot.lockedBy ?? row.user.id,
        })
        .onConflictDoNothing({ target: archiveFiles.storageKey })
        .returning({ id: archiveFiles.id });

      await tx
        .update(payrollClosingSnapshots)
        .set({ pdfUrl: storageKey })
        .where(eq(payrollClosingSnapshots.id, row.snapshot.id));

      if (archived) {
        generated += 1;
      }
    }

    return generated;
  });
}

async function main() {
  const once = process.argv.includes('--once');
  if (once) {
    const count = await processPendingPayslipPdfs();
    console.log(`Worker selesai (mode --once): ${count} slip PDF diproses.`);
    return;
  }

  console.log('HANYYM Worker berjalan (interval 10 detik, nol AI runtime)...');
  const tick = async () => {
    try {
      const count = await processPendingPayslipPdfs();
      if (count > 0) {
        console.log(`[worker] ${count} slip gaji PDF berhasil dibuat dan diarsipkan.`);
      }
    } catch (err) {
      console.error('[worker] Gagal memproses batch slip gaji:', err);
    }
  };

  await tick();
  setInterval(tick, 10_000);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
