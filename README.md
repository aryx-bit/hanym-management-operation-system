# HANYYM Management Operation System (MOS)

Aplikasi web operasional multi-gudang deterministik (tanpa AI runtime, tanpa Base44) untuk penjualan langsung botol kesehatan 3 warna (`UNGU`, `HIJAU`, `BIRU`) dengan skema Tunai, Cash Tempo, dan Angsuran 10 Bulan serta tutup buku 2× sebulan.

Sumber kebenaran spesifikasi sistem dan memori kerja agen: [`HANYYM-Vault/`](./HANYYM-Vault).

## Struktur Monorepo

- `apps/web` — Aplikasi full-stack Next.js App Router (11 halaman operasional + REST API transaksional + Argon2id/JWT + RBAC 6 peran)
- `apps/worker` — Background worker pencetak & pengarsip Slip Gaji PDF terkunci
- `packages/domain` — Engine finansial murni (`bigint` integer Rupiah, payroll, CN/MINREF 50:50, kasbon 3 lajur, state machine, jadwal PJT 10 bulan)
- `packages/db` — Skema Drizzle ORM, migrasi SQL reversibel (`0001_up.sql`/`0001_down.sql`), PostgreSQL RLS, trigger lock, dan validasi deterministik pra-closing
- `packages/pdf` — Template server-side `@react-pdf/renderer` Slip Gaji Terkunci ber-checksum SHA-256
- `packages/ui` — Komponen antarmuka bersama termasuk `CurrencyInput` (khusus integer Rupiah)
- `infra/` — `docker-compose.yml` (`postgres:16-alpine` + `minio`)

## Menjalankan Aplikasi (Data Migrasi Kosong)

1. Inisialisasi skema database & akun `OWNER` awal (tanpa data migrasi Excel November):
   ```bash
   pnpm db:bootstrap
   ```
   Akun awal default: `owner@hanyym.id` / `HanyymOwner#2026`.

2. (Opsional) Isi data & akun demo untuk uji coba:
   ```bash
   pnpm db:seed:demo
   ```
   Perintah ini membuat 2 gudang, stok 3 warna, slot demo, 5 contoh Surat Pesanan,
   kasbon 3 lajur, serta akun untuk setiap peran. Seed bersifat idempotent.

3. Jalankan server pengembangan web:
   ```bash
   pnpm dev
   ```
   Buka `http://localhost:3000`.

### Akun Demo

| Peran | Email | Kata Sandi |
|---|---|---|
| OWNER | `owner@hanyym.id` | `HanyymOwner#2026` |
| ADMIN | `admin@hanyym.id` | `HanyymDemo#2026` |
| COORDINATOR | `coordinator@hanyym.id` | `HanyymDemo#2026` |
| DELIVERY | `delivery@hanyym.id` | `HanyymDemo#2026` |
| BOXER | `boxer@hanyym.id` | `HanyymDemo#2026` |
| DEMONSTRATOR | `demonstrator@hanyym.id` | `HanyymDemo#2026` |
| ADMIN (Surabaya) | `admin.sby@hanyym.id` | `HanyymDemo#2026` |
| BOXER (Surabaya) | `boxer.sby@hanyym.id` | `HanyymDemo#2026` |
| DEMONSTRATOR (Surabaya) | `demonstrator.sby@hanyym.id` | `HanyymDemo#2026` |

## Menjalankan Seluruh Gate Verifikasi

```bash
pnpm lint:no-ai
pnpm typecheck
pnpm lint
pnpm test:benchmark
pnpm test:rls
pnpm test:preclosing
pnpm build
node scripts/progress-log.mjs check
```
