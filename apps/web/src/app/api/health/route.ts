import * as nodeCrypto from 'node:crypto';
import { getDbHandle, sql } from '@hanyym/db';
import { NextResponse } from 'next/server';
import { readJwtSecretString } from '@/lib/auth-secret';
import { ensureInitializedDb } from '@/server/auth';

export async function GET() {
  try {
    await ensureInitializedDb();
    const handle = await getDbHandle();
    await handle.db.execute(sql`SELECT 1`);
    const argon2Supported =
      typeof (nodeCrypto as unknown as { argon2?: unknown }).argon2 === 'function';
    const jwtSecretReady = (() => {
      try {
        readJwtSecretString();
        return true;
      } catch {
        return false;
      }
    })();
    return NextResponse.json({
      status: 'ok',
      database: handle.isPglite ? 'pglite-postgres16' : 'postgresql',
      storage: process.env.S3_MODE ?? 'local',
      aiRuntime: 'disabled',
      argon2Supported,
      jwtSecretReady,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: 'error', message: err instanceof Error ? err.message : 'Healthcheck failed' },
      { status: 503 },
    );
  }
}
