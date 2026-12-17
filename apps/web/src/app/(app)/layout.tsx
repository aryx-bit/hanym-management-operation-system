import { eq, warehouses, withSystemTx } from '@hanyym/db';
import { redirect } from 'next/navigation';
import React from 'react';
import { AppShell } from '@/components/app-shell';
import { getSessionUser, hasRefreshCookie } from '@/server/auth';
import { normalizeRole } from '@/lib/role';

export const dynamic = 'force-dynamic';

export default async function ProtectedAppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) {
    if (await hasRefreshCookie()) {
      redirect('/api/auth/refresh?next=%2Fdashboard');
    }
    redirect('/login');
  }

  const normalizedRole = normalizeRole(user.role);
  let warehouseCode: string | null = null;
  let warehouseName: string | null = null;
  let warehouseCity: string | null = null;

  if (normalizedRole !== 'Owner' && user.warehouseId) {
    try {
      const [wh] = await withSystemTx((tx) =>
        tx
          .select({
            code: warehouses.code,
            name: warehouses.name,
            city: warehouses.city,
          })
          .from(warehouses)
          .where(eq(warehouses.id, user.warehouseId!))
          .limit(1),
      );
      if (wh) {
        warehouseCode = wh.code;
        warehouseName = wh.name;
        warehouseCity = wh.city;
      }
    } catch {
      // Tetap lanjut dengan fallback normalisasi cabang bila lookup gagal.
    }
  }

  return (
    <AppShell
      user={{
        ...user,
        role: normalizedRole,
        warehouseCode,
        warehouseName,
        warehouseCity,
      }}
    >
      {children}
    </AppShell>
  );
}
