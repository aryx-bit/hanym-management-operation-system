import {
  and,
  asc,
  closingPeriods,
  desc,
  eq,
  extractRows,
  hashPassword,
  inArray,
  isNull,
  kasbonLedger,
  partnerTeams,
  payrollClosingSnapshots,
  products,
  salesOrders,
  sql,
  stockLevels,
  users,
  warehouses,
  withScopedTx,
  withSystemTx,
  writeAuditLog,
} from '@hanyym/db';
import {
  assertWarehouseAccess,
  ConflictError,
  ForbiddenError,
  fromDbNumeric,
  type Role,
  type SessionScope,
  ValidationError,
} from '@hanyym/domain';

export async function listReferenceData(scope: SessionScope) {
  return withScopedTx(scope, async (tx) => {
    const whWhere = scope.role === 'OWNER' ? undefined : eq(warehouses.id, scope.warehouseId!);
    const whList = await tx
      .select({
        id: warehouses.id,
        code: warehouses.code,
        name: warehouses.name,
        city: warehouses.city,
        address: warehouses.address,
        opnameInProgress: warehouses.opnameInProgress,
        isActive: warehouses.isActive,
      })
      .from(warehouses)
      .where(whWhere)
      .orderBy(asc(warehouses.code));

    const userWhere = scope.role === 'OWNER' ? undefined : eq(users.warehouseId, scope.warehouseId!);
    const userList = await tx
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        warehouseId: users.warehouseId,
        partnerTeamId: users.partnerTeamId,
        isActive: users.isActive,
      })
      .from(users)
      .where(userWhere)
      .orderBy(asc(users.fullName));

    const teamWhere =
      scope.role === 'OWNER' ? undefined : eq(partnerTeams.warehouseId, scope.warehouseId!);
    const teamList = await tx
      .select()
      .from(partnerTeams)
      .where(teamWhere)
      .orderBy(asc(partnerTeams.label));

    const productList = await tx
      .select()
      .from(products)
      .orderBy(asc(products.sku));

    const periodWhere =
      scope.role === 'OWNER' ? undefined : eq(closingPeriods.warehouseId, scope.warehouseId!);
    const periodList = await tx
      .select()
      .from(closingPeriods)
      .where(periodWhere)
      .orderBy(desc(closingPeriods.year), desc(closingPeriods.month), desc(closingPeriods.closingNo));

    const canSeeEmails = scope.role === 'OWNER' || scope.role === 'ADMIN';

    return {
      warehouses: whList,
      users: userList.map((user) => ({
        ...user,
        email: canSeeEmails ? user.email : null,
      })),
      partnerTeams: teamList,
      products: productList,
      closingPeriods: periodList,
    };
  });
}

export async function createWarehouse(
  scope: SessionScope,
  input: { code: string; name: string; city: string; address?: string },
) {
  if (scope.role !== 'OWNER') {
    throw new ForbiddenError('FORBIDDEN_ROLE', 'Hanya OWNER yang dapat menambahkan gudang baru');
  }
  return withScopedTx(scope, async (tx) => {
    const code = input.code.trim().toUpperCase();
    const [existing] = await tx
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(eq(warehouses.code, code))
      .limit(1);
    if (existing) {
      throw new ConflictError('WAREHOUSE_CODE_TAKEN', 'Kode gudang sudah digunakan');
    }

    const [wh] = await tx
      .insert(warehouses)
      .values({
        code,
        name: input.name.trim(),
        city: input.city.trim(),
        address: input.address?.trim() || null,
      })
      .returning();

    const prods = await tx.select().from(products);
    for (const p of prods) {
      await tx
        .insert(stockLevels)
        .values({
          warehouseId: wh!.id,
          productId: p.id,
          qtyOnHand: 0,
          qtyQuarantine: 0,
        })
        .onConflictDoNothing();
    }

    await writeAuditLog(tx, {
      scope,
      warehouseId: wh!.id,
      entity: 'warehouses',
      entityId: wh!.id,
      action: 'CREATE',
      after: { code: wh!.code, name: wh!.name, city: wh!.city },
    });

    return wh!;
  });
}

export async function createStaffUser(
  scope: SessionScope,
  input: {
    email: string;
    fullName: string;
    role: Role;
    warehouseId?: string | null;
    password: string;
  },
) {
  if (scope.role !== 'OWNER' && scope.role !== 'ADMIN') {
    throw new ForbiddenError('FORBIDDEN_ROLE', 'Hanya OWNER atau ADMIN yang dapat mendaftarkan staf');
  }
  if (scope.role === 'ADMIN' && input.role === 'OWNER') {
    throw new ForbiddenError('FORBIDDEN_ROLE', 'ADMIN tidak dapat membuat akun OWNER');
  }

  const resolvedWarehouseId =
    input.role === 'OWNER'
      ? null
      : scope.role === 'OWNER'
        ? (input.warehouseId ?? null)
        : scope.warehouseId;

  if (input.role !== 'OWNER' && !resolvedWarehouseId) {
    throw new ValidationError('WAREHOUSE_REQUIRED', 'Staf non-OWNER wajib terikat ke satu gudang');
  }
  if (resolvedWarehouseId) {
    assertWarehouseAccess(scope, resolvedWarehouseId);
  }
  if (input.password.length < 8) {
    throw new ValidationError('PASSWORD_TOO_SHORT', 'Kata sandi minimal 8 karakter');
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const passwordHash = await hashPassword(input.password);

  return withSystemTx(async (tx) => {
    if (resolvedWarehouseId) {
      const [wh] = await tx
        .select({ id: warehouses.id, isActive: warehouses.isActive })
        .from(warehouses)
        .where(eq(warehouses.id, resolvedWarehouseId))
        .limit(1);
      if (!wh) {
        throw new ValidationError('WAREHOUSE_NOT_FOUND', 'Gudang tidak ditemukan');
      }
      if (!wh.isActive) {
        throw new ValidationError('WAREHOUSE_INACTIVE', 'Gudang tidak aktif');
      }
    }

    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existing) {
      throw new ConflictError('EMAIL_TAKEN', 'Email sudah terdaftar');
    }

    const [created] = await tx
      .insert(users)
      .values({
        email: normalizedEmail,
        fullName: input.fullName.trim(),
        role: input.role,
        warehouseId: resolvedWarehouseId,
        passwordHash,
      })
      .returning({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        warehouseId: users.warehouseId,
      });

    await writeAuditLog(tx, {
      scope,
      warehouseId: resolvedWarehouseId,
      entity: 'users',
      entityId: created!.id,
      action: 'CREATE',
      after: { email: created!.email, role: created!.role, warehouseId: resolvedWarehouseId },
    });

    return created!;
  });
}

export async function createPartnerTeam(
  scope: SessionScope,
  input: {
    warehouseId: string;
    label: string;
    boxerUserId: string;
    demonstratorUserId: string;
  },
) {
  if (scope.role !== 'OWNER' && scope.role !== 'ADMIN') {
    throw new ForbiddenError('FORBIDDEN_ROLE', 'Hanya OWNER atau ADMIN yang dapat membentuk pasangan tim');
  }
  assertWarehouseAccess(scope, input.warehouseId);

  const label = input.label.trim();
  if (label.length < 3) {
    throw new ValidationError('LABEL_REQUIRED', 'Label pasangan tim minimal 3 karakter');
  }
  if (input.boxerUserId === input.demonstratorUserId) {
    throw new ValidationError('PARTNER_INVALID', 'Boxer dan Demonstrator harus akun berbeda');
  }

  return withSystemTx(async (tx) => {
    const members = await tx
      .select()
      .from(users)
      .where(inArray(users.id, [input.boxerUserId, input.demonstratorUserId]));

    if (members.length !== 2) {
      throw new ValidationError('PARTNER_MEMBER_NOT_FOUND', 'Akun Boxer atau Demonstrator tidak ditemukan');
    }
    const boxer = members.find((u) => u.id === input.boxerUserId);
    const demonstrator = members.find((u) => u.id === input.demonstratorUserId);
    if (!boxer || boxer.role !== 'BOXER') {
      throw new ValidationError('PARTNER_ROLE_INVALID', 'Akun boxer harus memiliki peran BOXER');
    }
    if (!demonstrator || demonstrator.role !== 'DEMONSTRATOR') {
      throw new ValidationError(
        'PARTNER_ROLE_INVALID',
        'Akun demonstrator harus memiliki peran DEMONSTRATOR',
      );
    }
    if (!boxer.isActive || !demonstrator.isActive) {
      throw new ValidationError('PARTNER_MEMBER_INACTIVE', 'Kedua anggota pasangan tim harus aktif');
    }
    if (
      boxer.warehouseId !== input.warehouseId ||
      demonstrator.warehouseId !== input.warehouseId
    ) {
      throw new ValidationError(
        'PARTNER_WAREHOUSE_MISMATCH',
        'Kedua anggota pasangan tim wajib berasal dari gudang yang sama',
      );
    }
    if (boxer.partnerTeamId || demonstrator.partnerTeamId) {
      throw new ConflictError(
        'PARTNER_ALREADY_PAIRED',
        'Salah satu anggota sudah tergabung dalam pasangan tim',
      );
    }

    const [duplicate] = await tx
      .select({ id: partnerTeams.id })
      .from(partnerTeams)
      .where(
        and(
          eq(partnerTeams.warehouseId, input.warehouseId),
          eq(partnerTeams.isActive, true),
          eq(partnerTeams.boxerUserId, input.boxerUserId),
          eq(partnerTeams.demonstratorUserId, input.demonstratorUserId),
        ),
      )
      .limit(1);
    if (duplicate) {
      throw new ConflictError('PARTNER_ALREADY_EXISTS', 'Pasangan tim ini sudah terdaftar');
    }

    const [team] = await tx
      .insert(partnerTeams)
      .values({
        warehouseId: input.warehouseId,
        label,
        boxerUserId: input.boxerUserId,
        demonstratorUserId: input.demonstratorUserId,
        shareBasis: 50,
      })
      .returning();

    await tx
      .update(users)
      .set({ partnerTeamId: team!.id })
      .where(inArray(users.id, [input.boxerUserId, input.demonstratorUserId]));

    await writeAuditLog(tx, {
      scope,
      warehouseId: input.warehouseId,
      entity: 'partner_teams',
      entityId: team!.id,
      action: 'CREATE',
      after: { label: team!.label, boxerUserId: input.boxerUserId, demonstratorUserId: input.demonstratorUserId },
    });

    return team!;
  });
}

export async function getDashboardMetrics(scope: SessionScope) {
  return withScopedTx(scope, async (tx) => {
    const isOwner = scope.role === 'OWNER';
    const isAdmin = scope.role === 'ADMIN';
    const whId = scope.warehouseId;

    if (!isOwner && !whId) {
      throw new ValidationError('WAREHOUSE_REQUIRED', 'Akun staf wajib terikat ke gudang');
    }

    // Boxer & Demonstrator hanya menerima data alur kerja pribadi — tanpa
    // omzet/stock global atau snapshot payroll pegawai lain.
    if (scope.role === 'BOXER' || scope.role === 'DEMONSTRATOR') {
      const recentSp = await tx
        .select({
          id: salesOrders.id,
          spNumber: salesOrders.spNumber,
          customerName: salesOrders.customerName,
          spType: salesOrders.spType,
          totalValue: salesOrders.totalValue,
          status: salesOrders.status,
          orderDate: salesOrders.orderDate,
        })
        .from(salesOrders)
        .where(
          and(
            isNull(salesOrders.deletedAt),
            eq(salesOrders.warehouseId, whId!),
            scope.role === 'BOXER'
              ? eq(salesOrders.boxerId, scope.userId)
              : eq(salesOrders.demonstratorId, scope.userId),
          ),
        )
        .orderBy(desc(salesOrders.createdAt))
        .limit(8);

      const kasbonRows = await tx
        .select({ amount: kasbonLedger.amount, status: kasbonLedger.status })
        .from(kasbonLedger)
        .where(and(eq(kasbonLedger.userId, scope.userId), eq(kasbonLedger.warehouseId, whId!)));

      let approvedKasbonTotal = 0n;
      for (const k of kasbonRows) {
        if (k.status === 'APPROVED' || k.status === 'POSTED') {
          approvedKasbonTotal += k.amount;
        }
      }

      return {
        role: scope.role,
        grossActiveValue: 0n,
        pendingValue: 0n,
        activeSpCount: 0,
        pendingSpCount: 0,
        approvedKasbonTotal,
        byWarehouse: [],
        stockByVariant: [],
        recentSp,
        recentSnapshots: [],
      };
    }

    const whFilter = isOwner ? sql`TRUE` : sql`so.warehouse_id = ${whId}::uuid`;

    const omzetRes = await tx.execute(sql`
      SELECT
        COALESCE(SUM(CASE WHEN so.status IN ('ACTIVE','PAID_OFF','PARTIAL_MINREF') THEN so.total_value ELSE 0 END), 0)::text AS gross_active,
        COALESCE(SUM(CASE WHEN so.status = 'PENDING_SP' THEN so.total_value ELSE 0 END), 0)::text AS pending_value,
        COUNT(CASE WHEN so.status IN ('ACTIVE','PAID_OFF','PARTIAL_MINREF') THEN 1 END)::int AS active_sp_count,
        COUNT(CASE WHEN so.status = 'PENDING_SP' THEN 1 END)::int AS pending_sp_count
      FROM sales_orders so
      WHERE so.deleted_at IS NULL AND ${whFilter}
    `);
    const omzetRow = extractRows<{
      gross_active: string;
      pending_value: string;
      active_sp_count: number;
      pending_sp_count: number;
    }>(omzetRes)[0];

    const byWarehouseRes = await tx.execute(sql`
      SELECT
        w.code AS warehouse_code,
        w.name AS warehouse_name,
        COALESCE(SUM(CASE WHEN so.status IN ('ACTIVE','PAID_OFF','PARTIAL_MINREF') AND so.deleted_at IS NULL THEN so.total_value ELSE 0 END), 0)::text AS gross_value,
        COUNT(so.id)::int AS sp_count
      FROM warehouses w
      LEFT JOIN sales_orders so ON so.warehouse_id = w.id
      WHERE ${isOwner ? sql`TRUE` : sql`w.id = ${whId}::uuid`}
      GROUP BY w.id, w.code, w.name
      ORDER BY w.code ASC
    `);
    const byWarehouse = extractRows<{
      warehouse_code: string;
      warehouse_name: string;
      gross_value: string;
      sp_count: number;
    }>(byWarehouseRes).map((r) => ({
      warehouseCode: r.warehouse_code,
      warehouseName: r.warehouse_name,
      grossValue: fromDbNumeric(r.gross_value).toString(),
      spCount: Number(r.sp_count),
    }));

    const stockRes = await tx.execute(sql`
      SELECT
        p.variant::text AS variant,
        COALESCE(SUM(sl.qty_on_hand), 0)::int AS qty_on_hand,
        COALESCE(SUM(sl.qty_quarantine), 0)::int AS qty_quarantine
      FROM products p
      LEFT JOIN stock_levels sl ON sl.product_id = p.id
        AND (${isOwner ? sql`TRUE` : sql`sl.warehouse_id = ${whId}::uuid`})
      GROUP BY p.variant
      ORDER BY p.variant ASC
    `);
    const stockByVariant = extractRows<{
      variant: string;
      qty_on_hand: number;
      qty_quarantine: number;
    }>(stockRes);

    // Gudang & Kurir hanya melihat kasbon miliknya sendiri; Admin/Owner dapat
    // melihat kasbon dalam cakupan gudang (Owner lintas gudang).
    const kasbonWhere =
      isOwner
        ? undefined
        : isAdmin
          ? eq(kasbonLedger.warehouseId, whId!)
          : and(eq(kasbonLedger.userId, scope.userId), eq(kasbonLedger.warehouseId, whId!));
    const kasbonRows = await tx
      .select({ amount: kasbonLedger.amount, status: kasbonLedger.status })
      .from(kasbonLedger)
      .where(kasbonWhere);

    let approvedKasbonTotal = 0n;
    for (const k of kasbonRows) {
      if (k.status === 'APPROVED' || k.status === 'POSTED') {
        approvedKasbonTotal += k.amount;
      }
    }

    const recentSp = await tx
      .select({
        id: salesOrders.id,
        spNumber: salesOrders.spNumber,
        customerName: salesOrders.customerName,
        spType: salesOrders.spType,
        totalValue: salesOrders.totalValue,
        status: salesOrders.status,
        orderDate: salesOrders.orderDate,
      })
      .from(salesOrders)
      .where(
        isOwner
          ? isNull(salesOrders.deletedAt)
          : and(isNull(salesOrders.deletedAt), eq(salesOrders.warehouseId, whId!)),
      )
      .orderBy(desc(salesOrders.createdAt))
      .limit(8);

    const recentSnapshots =
      isAdmin || isOwner
        ? await tx
            .select()
            .from(payrollClosingSnapshots)
            .where(isOwner ? undefined : eq(payrollClosingSnapshots.warehouseId, whId!))
            .orderBy(desc(payrollClosingSnapshots.lockedAt))
            .limit(6)
        : [];

    return {
      role: scope.role,
      grossActiveValue: fromDbNumeric(omzetRow?.gross_active ?? '0'),
      pendingValue: fromDbNumeric(omzetRow?.pending_value ?? '0'),
      activeSpCount: Number(omzetRow?.active_sp_count ?? 0),
      pendingSpCount: Number(omzetRow?.pending_sp_count ?? 0),
      approvedKasbonTotal,
      byWarehouse: isAdmin || isOwner ? byWarehouse : [],
      stockByVariant,
      recentSp,
      recentSnapshots,
    };
  });
}
