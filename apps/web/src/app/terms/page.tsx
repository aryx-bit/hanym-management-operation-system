import Link from 'next/link';

/**
 * Syarat & Ketentuan Penggunaan Hanym — Bahasa Indonesia.
 * Untuk pegawai dan admin internal (Boxer, Demonstrator, Gudang, Kurir, Admin, Owner).
 *
 * Cakupan: tanggung jawab pengguna, larangan pengguna, kebijakan penguncian closing,
 * kebijakan write-off, dan kebijakan advance.
 *
 * Tidak ada fitur AI runtime (sejalan dengan DEC-006 Hanym).
 */

export const metadata = {
  title: 'Syarat & Ketentuan — Hanym',
  description: 'Syarat dan ketentuan penggunaan Hanym Management Operation System.',
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-paper">
      <nav className="border-b border-line bg-white sticky top-0 z-20">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2 px-4 py-3 font-semibold text-ink hover:text-ink-800 transition"
          >
            ← Kembali ke Halaman Awal
          </Link>
        </div>
      </nav>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-16">
        <header className="mb-8">
          <h1 className="font-display font-bold text-ink text-2xl sm:text-3xl tracking-tight">
            Syarat &amp; Ketentuan Penggunaan Hanym
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Berlaku untuk seluruh pegawai dan admin internal Hanym.
            Terakhir diperbarui: 16 Desember 2026
          </p>
        </header>

        <article className="prose prose-invert max-w-none text-ink-soft leading-relaxed">
          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              1. Pendahuluan
            </h2>
            <p>
              Syarat &amp; Ketentuan ini mengatur penggunaan aplikasi Hanym Management
              Operation System oleh pegawai dan admin internal. Dengan menggunakan
              aplikasi ini, Anda setuju untuk terikat oleh semua ketentuan di bawah
              ini. Aplikasi ini tidak memuat fitur AI runtime.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              2. Tanggung Jawab Pengguna
            </h2>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                Memelihara kerahasiaan password dan akun Anda; tanggung jawab penuh
                atas semua aktivitas yang dilakukan dengan akun Anda.
              </li>
              <li>
                Hanya mengakses data gudang yang ada di cakupan peran dan gudang
                tempat Anda bekerja (kecuali Owner, yang memiliki akses lintas
                gudang).
              </li>
              <li>
                Demonstrator langsung menginput pembeli tanpa menunggu approval
                admin, namun tetap bertanggung jawab atas keakuratan data Surat
                Pesanan yang dibuat.
              </li>
              <li>
                Melaporkan segera kecurangan, kesalahan data, atau indikasi
                pelanggaran kepada Admin atau Owner.
              </li>
            </ul>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              3. Larangan Pengguna
            </h2>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                Tidak boleh mengakses atau mencoba mengakses data gudang lain di
                luar cakupan peran dan gudang tempat Anda bekerja.
              </li>
              <li>
                Tidak boleh mengubah atau menghapus data finansial secara paksa
                (tidak ada hard delete data finansial); semua perubahan harus
                melalui alur resmi dan ditulis ke audit log.
              </li>
              <li>
                Tidak boleh membuat form upload KTP atau form/menu CN manual di
                luar alur resmi sistem.
              </li>
              <li>
                Tidak boleh menggunakan aplikasi untuk keperluan di luar operasional
                penjualan botol 3 warna Hanym.
              </li>
              <li>
                Tidak boleh mencoba menonaktifkan Row-Level Security (RLS), trigger
                lock, atau constraint basis data yang menjaga integritas closing.
              </li>
            </ul>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              4. Kebijakan Penguncian Closing
            </h2>
            <p>
              Tutup buku dilakukan 2× sebulan (Closing 1: tanggal 1–15; Closing 2:
              tanggal 16–akhir bulan). Periode closing memiliki siklus status:
              Open → In Review → Locked.
            </p>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                Hanya Admin dan Owner yang dapat memulai Review dan mengunci
                (Lock) closing periode.
              </li>
              <li>
                Sebelum Lock, validasi deterministik pra-closing harus lulus tanpa
                BLOCKER (tidak ada duplikasi CN, split MINREF 50:50 selesai, tidak
                ada pesanan menunggu jadwal kirim (Menunggu JB) lewat jadwal, dan kasbon lintas bulan dengan alasan
                sah).
              </li>
              <li>
                Periode yang telah Locked immutable; slip gaji yang disnapshot
                tidak dapat diubah dan dianggap final.
              </li>
              <li>
                Saldo gaji negatif pada satu periode tidak dibayarkan (transfer
                Rp0, status DEFISIT), melainkan otomatis menjadi carry-over
                pengurang periode berikutnya.
              </li>
            </ul>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              5. Kebijakan Write-Off
            </h2>
            <p>
              Write-off adalah eksekusi resmi penutupan Surat Pesanan yang macet
              (Defaulted) oleh Owner setelah pelanggan macet dan botol tidak
              kembali.
            </p>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                Hanya Owner yang dapat menekan Written Off pada SP dengan status
                Defaulted, satu kali per ID SP.
              </li>
              <li>
                Jika pelanggan macet dan botol tidak kembali (stok tidak bertambah),
                sisa pokok memotong Value Kotor satu kali per ID SP.
              </li>
              <li>
                SP yang dicatat Written Off dipindahkan ke halaman /archive
                (Auto-Archive untuk seluruh status terminal).
              </li>
            </ul>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              6. Kebijakan Advance (Kasbon 3 Lajur)
            </h2>
            <p>
              Advance (kasbon) dikelola dalam 3 lajur utama beserta Deficit
              Carryover: Ops Advance, Cash Advance, dan Item Advance.
            </p>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                Setiap entri advance harus memiliki closing periode, lane, jumlah,
                dan sumber (Manual / Minref Split / Asset Installment).
              </li>
              <li>
                MINREF otomatis terbelah 50:50 ke lajur Item Advance.
              </li>
              <li>
                Kasbon lintas bulan tanpa alasan sah tidak diperbolehkan dan akan
                ditolak oleh validasi pra-closing.
              </li>
              <li>
                Total advance dikurangkan dari gaji bersih per partner per periode
                closing.
              </li>
            </ul>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              7. Perubahan Syarat &amp; Ketentuan
            </h2>
            <p>
              Hanym dapat memperbarui Syarat &amp; Ketentuan ini dari waktu ke
              waktu. Perubahan signifikan akan diinformasikan melalui aplikasi dan
              berlaku sejak tanggal pembaruan tertera di atas.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              8. Kontak
            </h2>
            <p>
              Untuk pertanyaan mengenai Syarat &amp; Ketentuan ini, silakan
              menghubungi Owner atau Admin Hanym melalui akun admin aplikasi.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
