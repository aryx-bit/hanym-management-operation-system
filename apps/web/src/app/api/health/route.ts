import { getDbHandle, sql } from '@hanyym/db';
import { NextResponse } from 'next/server';
import { ensureInitializedDb } from '@/server/auth';

export async function GET() {
  try {
    await ensureInitializedDb();
    const handle = await getDbHandle();
    await handle.db.execute(sql`SELECT 1`);
    return NextResponse.json({
      status: 'ok',
      database: handle.isPglite ? 'pglite-postgres16' : 'postgresql',
      storage: process.env.S3_MODE ?? 'local',
      aiRuntime: 'disabled',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: 'error', message: err instanceof Error ? err.message : 'Healthcheck failed' },
      { status: 503 },
    );
  }
}
