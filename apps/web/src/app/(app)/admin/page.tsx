'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useHanymStore } from '@/store/hanym-store';
import {
  ALL_ROLES,
  type PermissionKey,
  type Role,
  type TeamPairing,
  type UserAccount,
} from '@/types/hanym';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@hanyym/ui';
import { Key, Lock, Pencil, Plus, ShieldCheck, UserCheck, Users } from 'lucide-react';

const ROLE_LABEL: Record<Role, string> = {
  Boxer: 'Boxer',
  Demonstrator: 'Demonstrator',
  Gudang: 'Gudang',
  Kurir: 'Kurir',
  Admin: 'Admin',
  Owner: 'Owner',
};

const PERMISSIONS: PermissionKey[] = [
  'slots.manage',
  'slots.claim',
  'orders.create',
  'orders.edit',
  'inventory.manage',
  'delivery.execute',
  'installments.record',
  'advances.manage',
  'closing.review',
  'closing.lock',
  'orders.writeoff',
  'admin.panel',
];

const PERMISSION_LABEL: Record<PermissionKey, string> = {
  'slots.manage': 'Kelola Jadwal Demo',
  'slots.claim': 'Klaim Jadwal Demo',
  'orders.create': 'Buat Pesanan',
  'orders.edit': 'Ubah Pesanan',
  'inventory.manage': 'Kelola Gudang/Stok',
  'delivery.execute': 'Eksekusi Pengiriman',
  'installments.record': 'Catat Angsuran',
  'advances.manage': 'Kelola Advance',
  'closing.review': 'Review Closing',
  'closing.lock': 'Lock Closing',
  'orders.writeoff': 'Write-Off Order',
  'admin.panel': 'Akses Panel Admin',
};

type AdminTab = 'akun' | 'pairing' | 'akses';

type EditUserFormState = {
  id: string;
  fullName: string;
  role: Role;
  warehouseId: string;
  phone: string;
  isActive: boolean;
  password: string;
};

export default function AdminPage() {
  const {
    users,
    scopedUsers,
    warehouses,
    activeWarehouseId,
    teamPairings,
    scopedTeamPairings,
    currentRole,
    createUser,
    updateUser,
    resetUserPassword,
    updateTeamPairing,
  } = useHanymStore();

  const isOwner = currentRole === 'Owner';
  const isAdmin = currentRole === 'Admin';

  const visibleUsers = useMemo(
    () => (isOwner ? users : scopedUsers.filter((u) => u.role !== 'Owner')),
    [isOwner, users, scopedUsers],
  );
  const visibleTeamPairings = useMemo(
    () => (isOwner ? teamPairings : scopedTeamPairings),
    [isOwner, teamPairings, scopedTeamPairings],
  );
  const allowedRoles = useMemo<readonly Role[]>(
    () => (isOwner ? ALL_ROLES : ALL_ROLES.filter((r) => r !== 'Owner')),
    [isOwner],
  );
  const allowedWarehouses = useMemo(
    () => (isOwner ? warehouses : warehouses.filter((w) => w.id === activeWarehouseId)),
    [isOwner, warehouses, activeWarehouseId],
  );

  const [tab, setTab] = useState<AdminTab>('akun');

  // Owner tidak boleh membuka tab Konfigurasi Akses — hanya Admin.
  useEffect(() => {
    if (!isAdmin && tab === 'akses') {
      setTab('akun');
    }
  }, [isAdmin, tab]);

  // Tab Akun state
  const [createForm, setCreateForm] = useState({
    code: '',
    fullName: '',
    username: '',
    role: 'Boxer' as Role,
    warehouseId: isOwner ? '' : activeWarehouseId,
    phone: '',
    initialPassword: '',
  });

  useEffect(() => {
    if (!isOwner && activeWarehouseId) {
      setCreateForm((prev) => ({ ...prev, warehouseId: activeWarehouseId }));
      setPairForm((prev) => (prev.id ? prev : { ...prev, warehouseId: activeWarehouseId }));
    }
  }, [isOwner, activeWarehouseId]);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditUserFormState | null>(null);
  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Tab Pairing state
  const [pairForm, setPairForm] = useState({
    id: '' as string | undefined,
    warehouseId: isOwner ? '' : activeWarehouseId,
    pairCode: '',
    boxerId: '',
    demonstratorId: '',
    isActive: true,
  });
  const [editingPairId, setEditingPairId] = useState<string | null>(null);

  // Tab Akses state
  const [permsUserId, setPermsUserId] = useState<string | null>(null);
  const [perms, setPerms] = useState<Record<PermissionKey, boolean>>(
    {} as Record<PermissionKey, boolean>,
  );

  const boxers = useMemo(
    () =>
      visibleUsers.filter(
        (u) =>
          u.role === 'Boxer' &&
          u.isActive &&
          (!pairForm.warehouseId || u.warehouseId === pairForm.warehouseId),
      ),
    [visibleUsers, pairForm.warehouseId],
  );
  const demonstrators = useMemo(
    () =>
      visibleUsers.filter(
        (u) =>
          u.role === 'Demonstrator' &&
          u.isActive &&
          (!pairForm.warehouseId || u.warehouseId === pairForm.warehouseId),
      ),
    [visibleUsers, pairForm.warehouseId],
  );
  const nonOwnerUsers = useMemo(
    () => visibleUsers.filter((u) => u.role !== 'Owner'),
    [visibleUsers],
  );

  const handleStartEditUser = useCallback((user: UserAccount) => {
    setError(null);
    setNotice(null);
    setEditingUserId(user.id);
    setEditForm({
      id: user.id,
      fullName: user.fullName,
      role: user.role,
      warehouseId: user.warehouseId,
      phone: user.phone,
      isActive: user.isActive,
      password: '',
    });
  }, []);

  const handleCreateUser = useCallback(() => {
    setError(null);
    setNotice(null);
    const targetWarehouseId = isOwner ? createForm.warehouseId : activeWarehouseId;
    if (
      !createForm.code.trim() ||
      !createForm.fullName.trim() ||
      !createForm.username.trim() ||
      !targetWarehouseId ||
      !createForm.phone.trim() ||
      !createForm.initialPassword
    ) {
      setError('Semua field wajib diisi.');
      return;
    }
    if (!isOwner && createForm.role === 'Owner') {
      setError('Admin tidak diizinkan membuat akun Owner.');
      return;
    }
    if (createForm.initialPassword.length < 6) {
      setError('Password minimal 6 karakter.');
      return;
    }
    const res = createUser({
      code: createForm.code.trim(),
      fullName: createForm.fullName.trim(),
      username: createForm.username.trim(),
      role: createForm.role,
      warehouseId: targetWarehouseId,
      phone: createForm.phone.trim(),
      initialPassword: createForm.initialPassword,
    });
    if (res.ok) {
      setNotice(`Akun ${res.data?.fullName} berhasil dibuat.`);
      setCreateForm({
        code: '',
        fullName: '',
        username: '',
        role: 'Boxer',
        warehouseId: isOwner ? '' : activeWarehouseId,
        phone: '',
        initialPassword: '',
      });
    } else {
      setError(res.message);
    }
  }, [createUser, createForm, isOwner, activeWarehouseId]);

  const handleSaveEditUser = useCallback(() => {
    if (!editForm) return;
    setError(null);
    setNotice(null);
    if (!isOwner && editForm.role === 'Owner') {
      setError('Admin tidak diizinkan mengubah peran ke Owner.');
      return;
    }
    const targetWarehouseId = isOwner ? editForm.warehouseId : activeWarehouseId;
    if (!editForm.fullName.trim()) {
      setError('Nama lengkap wajib diisi.');
      return;
    }
    if (editForm.password.trim().length > 0 && editForm.password.trim().length < 6) {
      setError('Password baru minimal 6 karakter.');
      return;
    }

    const res = updateUser(editForm.id, {
      fullName: editForm.fullName.trim(),
      role: editForm.role,
      warehouseId: targetWarehouseId,
      phone: editForm.phone.trim(),
      isActive: editForm.isActive,
    });
    if (!res.ok) {
      setError(res.message);
      return;
    }

    if (editForm.password.trim().length >= 6) {
      const pwRes = resetUserPassword(editForm.id, editForm.password.trim());
      if (!pwRes.ok) {
        setError(pwRes.message);
        return;
      }
    }

    setNotice(`Profil ${res.data?.fullName} diperbarui.`);
    setEditingUserId(null);
    setEditForm(null);
  }, [updateUser, resetUserPassword, editForm, isOwner, activeWarehouseId]);

  const handleResetPassword = useCallback(() => {
    if (!resetTarget || !resetPassword) return;
    setError(null);
    setNotice(null);
    if (resetPassword.length < 6) {
      setError('Password minimal 6 karakter.');
      return;
    }
    const res = resetUserPassword(resetTarget, resetPassword);
    if (res.ok) {
      setNotice(`Password ${res.data?.fullName} berhasil direset.`);
      setResetTarget(null);
      setResetPassword('');
    } else {
      setError(res.message);
    }
  }, [resetUserPassword, resetTarget, resetPassword]);

  // Pairing
  const handleSavePairing = useCallback(() => {
    setError(null);
    setNotice(null);
    const targetWarehouseId = isOwner ? pairForm.warehouseId : activeWarehouseId;
    if (
      !targetWarehouseId ||
      !pairForm.pairCode.trim() ||
      !pairForm.boxerId ||
      !pairForm.demonstratorId
    ) {
      setError('Semua field wajib diisi.');
      return;
    }
    const res = updateTeamPairing({
      id: pairForm.id,
      warehouseId: targetWarehouseId,
      pairCode: pairForm.pairCode.trim(),
      boxerId: pairForm.boxerId,
      demonstratorId: pairForm.demonstratorId,
      isActive: pairForm.isActive,
    });
    if (res.ok) {
      setNotice(
        `Team Pairing "${res.data?.pairCode}" berhasil ${pairForm.id ? 'diperbarui' : 'dibuat'}.`,
      );
      setPairForm({
        id: undefined,
        warehouseId: isOwner ? '' : activeWarehouseId,
        pairCode: '',
        boxerId: '',
        demonstratorId: '',
        isActive: true,
      });
      setEditingPairId(null);
    } else {
      setError(res.message);
    }
  }, [updateTeamPairing, pairForm, isOwner, activeWarehouseId]);

  const handleEditPairing = useCallback((pair: TeamPairing) => {
    setError(null);
    setNotice(null);
    setEditingPairId(pair.id);
    setPairForm({
      id: pair.id,
      warehouseId: pair.warehouseId,
      pairCode: pair.pairCode,
      boxerId: pair.boxerId,
      demonstratorId: pair.demonstratorId,
      isActive: pair.isActive,
    });
  }, []);

  // Akses
  const handleLoadPerms = useCallback((user: UserAccount) => {
    setPermsUserId(user.id);
    const p: Record<PermissionKey, boolean> = {} as Record<PermissionKey, boolean>;
    for (const key of PERMISSIONS) p[key] = user.permissions.includes(key);
    setPerms(p);
  }, []);

  const handleSavePerms = useCallback(() => {
    if (!permsUserId) return;
    setError(null);
    setNotice(null);
    const selected = PERMISSIONS.filter((k) => perms[k]);
    const res = updateUser(permsUserId, { permissions: selected });
    if (res.ok) {
      setNotice(`Hak akses ${res.data?.fullName} diperbarui.`);
    } else {
      setError(res.message);
    }
  }, [updateUser, permsUserId, perms]);

  return (
    <div className="min-h-[calc(100vh-72px)] space-y-5 fade-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-heading">Panel Admin</h1>
          <p className="mt-1 text-xs sm:text-sm text-ink-muted">
            Manajemen akun, pairing tim, dan konfigurasi akses.
          </p>
        </div>
      </div>

      {error && (
        <div
          id="admin-error-msg"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
          role="alert"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          {notice}
        </div>
      )}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Bagian Panel Admin"
        className="flex flex-wrap gap-1 border-b border-line"
      >
        <button
          id="admin-tab-akun"
          type="button"
          role="tab"
          aria-selected={tab === 'akun'}
          aria-controls="admin-panel-akun"
          onClick={() => setTab('akun')}
          className={`min-h-[44px] px-3.5 py-2 border-b-2 text-xs sm:text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau rounded-t-lg ${
            tab === 'akun'
              ? 'border-bottle-hijau text-bottle-hijau bg-emerald-50/50'
              : 'border-transparent text-ink-muted hover:text-ink hover:bg-paper'
          }`}
        >
          Manajemen Akun
        </button>
        <button
          id="admin-tab-pairing"
          type="button"
          role="tab"
          aria-selected={tab === 'pairing'}
          aria-controls="admin-panel-pairing"
          onClick={() => setTab('pairing')}
          className={`min-h-[44px] px-3.5 py-2 border-b-2 text-xs sm:text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau rounded-t-lg ${
            tab === 'pairing'
              ? 'border-bottle-hijau text-bottle-hijau bg-emerald-50/50'
              : 'border-transparent text-ink-muted hover:text-ink hover:bg-paper'
          }`}
        >
          Team Pairing
        </button>
        {isAdmin && (
          <button
            id="admin-tab-akses"
            type="button"
            role="tab"
            aria-selected={tab === 'akses'}
            aria-controls="admin-panel-akses"
            onClick={() => setTab('akses')}
            className={`min-h-[44px] px-3.5 py-2 border-b-2 text-xs sm:text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bottle-hijau rounded-t-lg ${
              tab === 'akses'
                ? 'border-bottle-hijau text-bottle-hijau bg-emerald-50/50'
                : 'border-transparent text-ink-muted hover:text-ink hover:bg-paper'
            }`}
          >
            Konfigurasi Akses
          </button>
        )}
      </div>

      {/* ===== TAB: MANAJEMEN AKUN ===== */}
      {tab === 'akun' && (
        <div
          id="admin-panel-akun"
          role="tabpanel"
          aria-labelledby="admin-tab-akun"
          className="space-y-4"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 min-w-0">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Daftar Akun</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 sm:p-5 space-y-3">
                  {visibleUsers.length === 0 ? (
                    <p className="text-xs text-ink-muted text-center">Belum ada akun.</p>
                  ) : (
                    visibleUsers.map((user) => {
                      const isEditing = editingUserId === user.id;
                      const warehouseCode =
                        warehouses.find((w) => w.id === user.warehouseId)?.code ?? user.warehouseId;
                      return (
                        <Card
                          key={user.id}
                          className={`border-line ${isEditing ? 'bg-emerald-50/40' : 'bg-white'}`}
                        >
                          <CardContent className="p-3.5 sm:p-4">
                            {isEditing && editForm ? (
                              <div className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  <div className="space-y-1">
                                    <label
                                      htmlFor={`admin-edit-fullname-${user.id}`}
                                      className="text-label block"
                                    >
                                      Nama lengkap
                                    </label>
                                    <input
                                      id={`admin-edit-fullname-${user.id}`}
                                      value={editForm.fullName}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, fullName: e.target.value })
                                      }
                                      className="field w-full min-w-0"
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <label
                                      htmlFor={`admin-edit-role-${user.id}`}
                                      className="text-label block"
                                    >
                                      Peran
                                    </label>
                                    <select
                                      id={`admin-edit-role-${user.id}`}
                                      value={editForm.role}
                                      onChange={(e) =>
                                        setEditForm({
                                          ...editForm,
                                          role: e.target.value as Role,
                                        })
                                      }
                                      className="field w-full min-w-0 text-xs font-semibold"
                                    >
                                      {allowedRoles.map((r) => (
                                        <option key={r} value={r}>
                                          {ROLE_LABEL[r]}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label
                                      htmlFor={`admin-edit-warehouse-${user.id}`}
                                      className="text-label block"
                                    >
                                      Gudang
                                    </label>
                                    <select
                                      id={`admin-edit-warehouse-${user.id}`}
                                      value={editForm.warehouseId}
                                      disabled={!isOwner}
                                      onChange={(e) =>
                                        setEditForm({
                                          ...editForm,
                                          warehouseId: e.target.value,
                                        })
                                      }
                                      className="field w-full min-w-0 text-xs font-semibold"
                                    >
                                      {allowedWarehouses.map((w) => (
                                        <option key={w.id} value={w.id}>
                                          {w.code} · {w.city}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label
                                      htmlFor={`admin-edit-phone-${user.id}`}
                                      className="text-label block"
                                    >
                                      Telepon
                                    </label>
                                    <input
                                      id={`admin-edit-phone-${user.id}`}
                                      value={editForm.phone}
                                      onChange={(e) =>
                                        setEditForm({ ...editForm, phone: e.target.value })
                                      }
                                      className="field w-full min-w-0"
                                    />
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <label
                                    htmlFor={`admin-edit-password-${user.id}`}
                                    className="text-label block"
                                  >
                                    Password Baru (opsional, min 6 karakter)
                                  </label>
                                  <input
                                    id={`admin-edit-password-${user.id}`}
                                    type="password"
                                    value={editForm.password}
                                    onChange={(e) =>
                                      setEditForm({ ...editForm, password: e.target.value })
                                    }
                                    placeholder="Kosongkan bila tidak mengubah password"
                                    className="field w-full min-w-0"
                                  />
                                </div>

                                <label className="min-h-[44px] inline-flex items-center gap-2.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={editForm.isActive}
                                    onChange={(e) =>
                                      setEditForm({ ...editForm, isActive: e.target.checked })
                                    }
                                    className="h-5 w-5 rounded border border-line-strong text-bottle-hijau focus:ring-bottle-hijau shrink-0"
                                  />
                                  <span
                                    className={`text-xs font-medium ${editForm.isActive ? 'text-ink' : 'text-ink-muted'}`}
                                  >
                                    {editForm.isActive ? 'Aktif' : 'Nonaktif (Soft-disable)'}
                                  </span>
                                </label>

                                <div className="flex gap-2">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      setEditingUserId(null);
                                      setEditForm(null);
                                    }}
                                    className="min-h-[44px] flex-1"
                                  >
                                    Batal
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    onClick={handleSaveEditUser}
                                    className="min-h-[44px] flex-1"
                                  >
                                    Simpan
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="font-semibold text-ink truncate">
                                      {user.fullName}
                                    </div>
                                    <div className="text-xs text-ink-muted truncate">
                                      {user.username} · {ROLE_LABEL[user.role]} · @{user.code}
                                    </div>
                                  </div>
                                  <Badge
                                    variant={user.isActive ? 'success' : 'default'}
                                    className="shrink-0"
                                  >
                                    {user.isActive ? 'Aktif' : 'Nonaktif'}
                                  </Badge>
                                </div>
                                <div className="text-xs text-ink-muted">
                                  {warehouseCode} · {user.phone}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleStartEditUser(user)}
                                    className="min-h-[44px] flex-1"
                                  >
                                    <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{' '}
                                    Edit
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setResetTarget(user.id);
                                      setResetPassword('');
                                    }}
                                    className="min-h-[44px] flex-1"
                                  >
                                    <Key className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{' '}
                                    Reset Password
                                  </Button>
                                  {!user.isActive && (
                                    <Button
                                      type="button"
                                      variant="primary"
                                      size="sm"
                                      onClick={() => {
                                        setEditForm({
                                          id: user.id,
                                          fullName: user.fullName,
                                          role: user.role,
                                          warehouseId: user.warehouseId,
                                          phone: user.phone,
                                          isActive: true,
                                          password: '',
                                        });
                                        setEditingUserId(user.id);
                                      }}
                                      className="min-h-[44px] flex-1"
                                    >
                                      Aktifkan Kembali
                                    </Button>
                                  )}
                                </div>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="lg:col-span-5 min-w-0 space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Tambah Akun Baru</CardTitle>
                </CardHeader>
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="admin-create-code" className="text-label block">
                      Kode
                    </label>
                    <input
                      id="admin-create-code"
                      value={createForm.code}
                      onChange={(e) => setCreateForm({ ...createForm, code: e.target.value })}
                      placeholder="Kode (contoh: asp)"
                      className="field w-full min-w-0"
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'admin-error-msg' : undefined}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-create-fullname" className="text-label block">
                      Nama Lengkap
                    </label>
                    <input
                      id="admin-create-fullname"
                      value={createForm.fullName}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, fullName: e.target.value })
                      }
                      placeholder="Nama Lengkap"
                      className="field w-full min-w-0"
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'admin-error-msg' : undefined}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-create-username" className="text-label block">
                      Username
                    </label>
                    <input
                      id="admin-create-username"
                      value={createForm.username}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, username: e.target.value })
                      }
                      placeholder="Username"
                      className="field w-full min-w-0"
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'admin-error-msg' : undefined}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-create-role" className="text-label block">
                      Peran
                    </label>
                    <select
                      id="admin-create-role"
                      value={createForm.role}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, role: e.target.value as Role })
                      }
                      className="field w-full min-w-0 text-xs font-semibold"
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'admin-error-msg' : undefined}
                    >
                      {allowedRoles.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-create-warehouse" className="text-label block">
                      Gudang
                    </label>
                    <select
                      id="admin-create-warehouse"
                      value={isOwner ? createForm.warehouseId : activeWarehouseId}
                      disabled={!isOwner}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, warehouseId: e.target.value })
                      }
                      className="field w-full min-w-0 text-xs font-semibold"
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'admin-error-msg' : undefined}
                    >
                      {isOwner && <option value="">Pilih Gudang</option>}
                      {allowedWarehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code} · {w.city}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-create-phone" className="text-label block">
                      Telepon
                    </label>
                    <input
                      id="admin-create-phone"
                      value={createForm.phone}
                      onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                      placeholder="Telepon"
                      className="field w-full min-w-0"
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'admin-error-msg' : undefined}
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-create-password" className="text-label block">
                      Password Awal (min 6)
                    </label>
                    <input
                      id="admin-create-password"
                      type="password"
                      value={createForm.initialPassword}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, initialPassword: e.target.value })
                      }
                      placeholder="Password Awal (min 6)"
                      className="field w-full min-w-0"
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? 'admin-error-msg' : undefined}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleCreateUser}
                    className="min-h-[44px] w-full"
                  >
                    <Plus className="h-4 w-4 shrink-0" aria-hidden="true" /> Buat Akun
                  </Button>
                </CardContent>
              </Card>

              {resetTarget && (
                <Card className="border-rose-200 bg-rose-50">
                  <CardContent className="p-4 sm:p-5 space-y-3">
                    <div className="text-xs font-bold text-rose-900 uppercase tracking-wider">
                      Reset / Ganti Password
                    </div>
                    <label htmlFor="admin-reset-password" className="sr-only">
                      Password baru
                    </label>
                    <input
                      id="admin-reset-password"
                      type="password"
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder="Password baru (min 6)"
                      className="field w-full min-w-0"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={handleResetPassword}
                        className="min-h-[44px] flex-1"
                      >
                        <Lock className="h-4 w-4 shrink-0" aria-hidden="true" /> Simpan
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setResetTarget(null);
                          setResetPassword('');
                        }}
                        className="min-h-[44px] flex-1"
                      >
                        Batal
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===== TAB: TEAM PAIRING ===== */}
      {tab === 'pairing' && (
        <div
          id="admin-panel-pairing"
          role="tabpanel"
          aria-labelledby="admin-tab-pairing"
          className="space-y-4"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 min-w-0">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Team Pairing (Boxer–Demonstrator)</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 sm:p-5 space-y-3">
                  {visibleTeamPairings.length === 0 ? (
                    <p className="text-xs text-ink-muted text-center">Belum ada pairing tim.</p>
                  ) : (
                    visibleTeamPairings.map((pair) => {
                      const isEditing = editingPairId === pair.id;
                      const boxer = visibleUsers.find((u) => u.id === pair.boxerId);
                      const demo = visibleUsers.find((u) => u.id === pair.demonstratorId);
                      return (
                        <Card
                          key={pair.id}
                          className={`border-line ${isEditing ? 'bg-emerald-50/40' : 'bg-white'}`}
                        >
                          <CardContent className="p-3.5 sm:p-4">
                            {isEditing ? (
                              <div className="space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  <div className="space-y-1">
                                    <label
                                      htmlFor={`admin-pair-paircode-${pair.id}`}
                                      className="text-label block"
                                    >
                                      Kode pasangan
                                    </label>
                                    <input
                                      id={`admin-pair-paircode-${pair.id}`}
                                      value={pairForm.pairCode}
                                      onChange={(e) =>
                                        setPairForm({ ...pairForm, pairCode: e.target.value })
                                      }
                                      placeholder="Kode pasangan"
                                      className="field w-full min-w-0"
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <label
                                      htmlFor={`admin-pair-warehouse-${pair.id}`}
                                      className="text-label block"
                                    >
                                      Gudang
                                    </label>
                                    <select
                                      id={`admin-pair-warehouse-${pair.id}`}
                                      value={pairForm.warehouseId}
                                      disabled={!isOwner}
                                      onChange={(e) =>
                                        setPairForm({ ...pairForm, warehouseId: e.target.value })
                                      }
                                      className="field w-full min-w-0 text-xs font-semibold"
                                    >
                                      {isOwner && <option value="">Pilih Gudang</option>}
                                      {allowedWarehouses.map((w) => (
                                        <option key={w.id} value={w.id}>
                                          {w.code} · {w.city}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label
                                      htmlFor={`admin-pair-boxer-${pair.id}`}
                                      className="text-label block"
                                    >
                                      Boxer
                                    </label>
                                    <select
                                      id={`admin-pair-boxer-${pair.id}`}
                                      value={pairForm.boxerId}
                                      onChange={(e) =>
                                        setPairForm({ ...pairForm, boxerId: e.target.value })
                                      }
                                      className="field w-full min-w-0 text-xs font-semibold"
                                    >
                                      <option value="">Pilih Boxer</option>
                                      {boxers.map((u) => (
                                        <option key={u.id} value={u.id}>
                                          {u.fullName}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="space-y-1">
                                    <label
                                      htmlFor={`admin-pair-demo-${pair.id}`}
                                      className="text-label block"
                                    >
                                      Demonstrator
                                    </label>
                                    <select
                                      id={`admin-pair-demo-${pair.id}`}
                                      value={pairForm.demonstratorId}
                                      onChange={(e) =>
                                        setPairForm({
                                          ...pairForm,
                                          demonstratorId: e.target.value,
                                        })
                                      }
                                      className="field w-full min-w-0 text-xs font-semibold"
                                    >
                                      <option value="">Pilih Demonstrator</option>
                                      {demonstrators.map((u) => (
                                        <option key={u.id} value={u.id}>
                                          {u.fullName}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>

                                <label className="min-h-[44px] inline-flex items-center gap-2.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={pairForm.isActive}
                                    onChange={(e) =>
                                      setPairForm({ ...pairForm, isActive: e.target.checked })
                                    }
                                    className="h-5 w-5 rounded border border-line-strong text-bottle-hijau focus:ring-bottle-hijau shrink-0"
                                  />
                                  <span className="text-xs font-medium text-ink">
                                    {pairForm.isActive ? 'Aktif' : 'Nonaktif'}
                                  </span>
                                </label>

                                <div className="flex gap-2">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      setEditingPairId(null);
                                      setPairForm({
                                        id: undefined,
                                        warehouseId: isOwner ? '' : activeWarehouseId,
                                        pairCode: '',
                                        boxerId: '',
                                        demonstratorId: '',
                                        isActive: true,
                                      });
                                    }}
                                    className="min-h-[44px] flex-1"
                                  >
                                    Batal
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    onClick={handleSavePairing}
                                    className="min-h-[44px] flex-1"
                                  >
                                    Simpan
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="font-semibold text-ink truncate">
                                      {pair.pairCode}
                                    </div>
                                    <div className="text-xs text-ink-muted truncate">
                                      {boxer?.fullName ?? '-'} (Boxer) + {demo?.fullName ?? '-'}{' '}
                                      (Demonstrator)
                                    </div>
                                  </div>
                                  <Badge
                                    variant={pair.isActive ? 'success' : 'default'}
                                    className="shrink-0"
                                  >
                                    {pair.isActive ? 'Aktif' : 'Nonaktif'}
                                  </Badge>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleEditPairing(pair)}
                                    className="min-h-[44px] flex-1"
                                  >
                                    <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{' '}
                                    Edit
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled
                                    className="min-h-[44px] flex-1 text-ink-muted"
                                  >
                                    Hapus (nonaktif saja)
                                  </Button>
                                </div>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="lg:col-span-5 min-w-0">
              <Card>
                <CardHeader>
                  <CardTitle>{editingPairId ? 'Edit Pairing' : 'Buat Pairing Baru'}</CardTitle>
                </CardHeader>
                <CardContent className="p-4 sm:p-5 space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="admin-create-pair-paircode" className="text-label block">
                      Kode pasangan
                    </label>
                    <input
                      id="admin-create-pair-paircode"
                      value={pairForm.pairCode}
                      onChange={(e) => setPairForm({ ...pairForm, pairCode: e.target.value })}
                      placeholder="Kode pasangan (contoh: asp / sri)"
                      className="field w-full min-w-0"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-create-pair-warehouse" className="text-label block">
                      Gudang
                    </label>
                    <select
                      id="admin-create-pair-warehouse"
                      value={isOwner ? pairForm.warehouseId : activeWarehouseId}
                      disabled={!isOwner}
                      onChange={(e) => setPairForm({ ...pairForm, warehouseId: e.target.value })}
                      className="field w-full min-w-0 text-xs font-semibold"
                    >
                      {isOwner && <option value="">Pilih Gudang</option>}
                      {allowedWarehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.code} · {w.city}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-create-pair-boxer" className="text-label block">
                      Boxer
                    </label>
                    <select
                      id="admin-create-pair-boxer"
                      value={pairForm.boxerId}
                      onChange={(e) => setPairForm({ ...pairForm, boxerId: e.target.value })}
                      className="field w-full min-w-0 text-xs font-semibold"
                    >
                      <option value="">Pilih Boxer</option>
                      {boxers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="admin-create-pair-demo" className="text-label block">
                      Demonstrator
                    </label>
                    <select
                      id="admin-create-pair-demo"
                      value={pairForm.demonstratorId}
                      onChange={(e) =>
                        setPairForm({ ...pairForm, demonstratorId: e.target.value })
                      }
                      className="field w-full min-w-0 text-xs font-semibold"
                    >
                      <option value="">Pilih Demonstrator</option>
                      {demonstrators.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="min-h-[44px] inline-flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pairForm.isActive}
                      onChange={(e) => setPairForm({ ...pairForm, isActive: e.target.checked })}
                      className="h-5 w-5 rounded border border-line-strong text-bottle-hijau focus:ring-bottle-hijau shrink-0"
                    />
                    <span className="text-xs font-medium text-ink">
                      {pairForm.isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </label>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleSavePairing}
                    className="min-h-[44px] w-full"
                  >
                    {editingPairId ? (
                      <>
                        <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" /> Simpan Perubahan
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4 shrink-0" aria-hidden="true" /> Buat Pairing
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* ===== TAB: KONFIGURASI AKSES ===== */}
      {/* Owner tidak boleh mengakses tab Konfigurasi Akses — hanya Admin. */}
      {isAdmin && tab === 'akses' && (
        <div
          id="admin-panel-akses"
          role="tabpanel"
          aria-labelledby="admin-tab-akses"
          className="space-y-4"
        >
          <Card>
            <CardHeader>
              <CardTitle>Konfigurasi Hak Akses per Pengguna</CardTitle>
              <p className="mt-1 text-xs text-ink-muted">
                Pilih pengguna pada gudang Anda, centang izin, lalu simpan.
              </p>
            </CardHeader>
            <CardContent className="p-4 sm:p-5 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="admin-perms-user" className="text-label block">
                  Pengguna
                </label>
                <select
                  id="admin-perms-user"
                  value={permsUserId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value;
                    if (!id) {
                      setPermsUserId(null);
                      setPerms({} as Record<PermissionKey, boolean>);
                      return;
                    }
                    const user = nonOwnerUsers.find((u) => u.id === id);
                    if (user) handleLoadPerms(user);
                  }}
                  className="field w-full sm:max-w-sm text-xs font-semibold"
                >
                  <option value="">Pilih pengguna</option>
                  {nonOwnerUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({ROLE_LABEL[u.role]})
                    </option>
                  ))}
                </select>
              </div>
              {permsUserId && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {PERMISSIONS.map((key) => (
                      <label
                        key={key}
                        htmlFor={`admin-perm-${key}`}
                        className="min-h-[44px] flex items-center gap-2.5 rounded-xl border border-line bg-paper/40 px-3 py-2 cursor-pointer hover:bg-paper"
                      >
                        <input
                          id={`admin-perm-${key}`}
                          type="checkbox"
                          checked={perms[key] ?? false}
                          onChange={(e) => setPerms({ ...perms, [key]: e.target.checked })}
                          className="h-5 w-5 rounded border border-line-strong text-bottle-hijau focus:ring-bottle-hijau shrink-0"
                        />
                        <span className="text-xs font-medium text-ink">
                          {PERMISSION_LABEL[key]}
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="flex">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleSavePerms}
                      className="min-h-[44px] w-full sm:w-auto"
                    >
                      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" /> Simpan Akses
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
