import Link from 'next/link';

/**
 * Kebijakan Privasi Hanym — Bahasa Indonesia.
 * Audience: pegawai Indonesia (Boxer, Demonstrator, Gudang, Kurir, Admin, Owner).
 *
 * Disusun mengacu pada UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi
 * (UU PDP): identitas pengendali data, dasar hukum, tujuan, retensi, hak subjek
 * data, keamanan, pemberitahuan insiden, dan kontak.
 *
 * Tidak ada fitur AI runtime (sejalan dengan DEC-006 Hanym).
 */

export const metadata = {
  title: 'Kebijakan Privasi — Hanym',
  description:
    'Kebijakan privasi Hanym Management Operation System sesuai UU Pelindungan Data Pribadi Indonesia.',
};

export default function PrivacyPage() {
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
            Kebijakan Privasi Hanym
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Terakhir diperbarui: 16 Desember 2026
          </p>
        </header>

        <article className="prose prose-invert max-w-none text-ink-soft leading-relaxed">
          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              1. Pendahuluan dan Dasar Hukum
            </h2>
            <p>
              Kebijakan Privasi ini menjelaskan bagaimana Hanym Management Operation
              System (&quot;Hanym&quot;, &quot;aplikasi&quot;, &quot;kami&quot;)
              mengelola data pribadi Anda sebagai pegawai, mitra, atau admin internal.
              Aplikasi ini dirancang untuk operasional multi-gudang penjualan botol 3
              warna (Ungu, Hijau, Biru) dan tidak memuat fitur AI runtime.
            </p>
            <p className="mt-2">
              Kami memproses data pribadi berdasarkan UU No. 27 Tahun 2022 tentang
              Pelindungan Data Pribadi (UU PDP) dengan dasar hukum: (a) pelaksanaan
              perjanjian kerja atau hubungan operasional dengan Anda; (b) pemenuhan
              kewajiban hukum, termasuk pencatatan keuangan dan perpajakan; (c)
              persetujuan yang Anda berikan untuk cookies atau pemrosesan tertentu;
              dan/atau (d) kepentingan sah yang wajar untuk keamanan dan integritas
              sistem.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              2. Identitas Pengendali Data
            </h2>
            <p>
              Pengendali data pribadi adalah pengelola Hanym Management Operation
              System. Untuk pertanyaan, permintaan hak subjek data, atau laporan
              insiden, hubungi:
            </p>
            <ul className="list-disc pl-5 mt-3 space-y-2 text-ink-soft">
              <li>
                <strong>Email:</strong>{' '}
                <a
                  href="mailto:owner@hanyym.id"
                  className="text-ink underline underline-offset-2"
                >
                  owner@hanyym.id
                </a>
              </li>
              <li>
                <strong>Kontak operasional:</strong> Admin atau Owner cabang gudang
                tempat Anda bekerja.
              </li>
            </ul>
            <p className="mt-2 text-sm">
              Pengendali akan memverifikasi identitas pemohon sebelum memproses
              permintaan yang berisi data pribadi.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              3. Data yang Kami Kumpulkan
            </h2>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                <strong>Data pribadi pegawai:</strong> nama lengkap, kode pegawai,
                username, email, nomor telepon, peran (Boxer, Demonstrator, Gudang,
                Kurir, Admin, Owner), dan gudang aktif.
              </li>
              <li>
                <strong>Data pelanggan:</strong> nama, nomor telepon, alamat,
                kelurahan, dan kecamatan pelanggan yang dicatat dalam Surat Pesanan
                (SP) oleh Demonstrator.
              </li>
              <li>
                <strong>Data transaksi:</strong> detail Surat Pesanan, metode
                pembayaran (tunai, cash tempo, atau angsuran), total nilai, jumlah
                unit, dan jadwal angsuran.
              </li>
              <li>
                <strong>Log aktivitas:</strong> catatan aksi operasional (pembuatan
                SP, dispatch, pengiriman angsuran, write-off, closing) dengan aktor,
                waktu, dan nilai sebelum/sesudah untuk audit trail.
              </li>
              <li>
                <strong>Preferensi perangkat:</strong> status verifikasi usia,
                preferensi cookie, dan token sesi yang disimpan di browser Anda.
              </li>
            </ul>
            <p>
              Kami tidak meminta data pribadi yang tidak relevan (misalnya foto KTP)
              dan tidak memproses data pribadi untuk pengambilan keputusan otomatis
              atau profiling dengan AI.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              4. Tujuan Penggunaan Data
            </h2>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>Mengelola akun pegawai dan hak akses berbasis peran (RBAC).</li>
              <li>Mencatat transaksi penjualan, angsuran, dan kasbon.</li>
              <li>Menghitung gaji bersih, insentif, dan carry-over defisit.</li>
              <li>
                Mengisolasi data per gudang agar pegawai hanya melihat data gudang
                tempatnya bekerja (kecuali Owner).
              </li>
              <li>
                Menulis audit log untuk keperluan audit, keamanan, dan tanggung jawab
                hukum operasional.
              </li>
            </ul>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              5. Cookies dan Penyimpanan Lokal
            </h2>
            <p>
              Saat ini aplikasi hanya menggunakan cookie dan penyimpanan lokal yang
              bersifat esensial dan preferensi; belum ada pelacak iklan, analitik
              pihak ketiga, atau cookie pemasaran yang dimuat.
            </p>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                <strong>Sesi autentikasi:</strong> cookie{' '}
                <code>hanyym_access</code> dan <code>hanyym_refresh</code> (HttpOnly,
                Secure di produksi, SameSite=Lax) untuk menjaga sesi login Anda.
              </li>
              <li>
                <strong>Persetujuan usia:</strong> cookie{' '}
                <code>hanym_age_consent</code> dan localStorage untuk menyimpan
                verifikasi usia minimal 17 tahun.
              </li>
              <li>
                <strong>Preferensi cookie:</strong> localStorage{' '}
                <code>hanym_cookie_prefs</code> untuk menyimpan pilihan Anda (Terima
                Semua / Tolak / Pengaturan). Pilihan non-esensial hanya dicatat
                sebagai preferensi dan tidak memuat pelacak tambahan.
              </li>
            </ul>
            <p>
              Cookie esensial diperlukan agar aplikasi berfungsi. Anda dapat menarik
              persetujuan cookie non-esensial kapan saja melalui pengaturan browser
              atau dengan menghapus preferensi cookie di browser; cookie esensial
              akan tetap diperlukan untuk login.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              6. Retensi Data
            </h2>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                Data akun pegawai disimpan selama hubungan kerja/operasional aktif
                dan setelahnya hanya sepanjang diperlukan untuk kewajiban hukum atau
                audit.
              </li>
              <li>
                Data transaksi, slip gaji, dan audit log keuangan disimpan minimal 10
                tahun sesuai kebutuhan dokumentasi keuangan dan perpajakan yang
                berlaku.
              </li>
              <li>
                Data pelanggan disimpan selama diperlukan untuk pemenuhan Surat
                Pesanan, penagihan angsuran, dan penyelesaian sengketa.
              </li>
              <li>
                Preferensi cookie di browser dapat Anda hapus kapan saja; token sesi
                berakhir otomatis setelah masa berlakunya habis atau saat logout.
              </li>
            </ul>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              7. Hak Subjek Data
            </h2>
            <p>Sesuai UU PDP, Anda berhak untuk:</p>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                Mendapatkan informasi tentang identitas pengendali, dasar hukum, dan
                tujuan pemrosesan data pribadi Anda.
              </li>
              <li>Mengakses dan memperoleh salinan data pribadi Anda.</li>
              <li>Meminta koreksi data pribadi yang tidak akurat atau tidak lengkap.</li>
              <li>
                Meminta penghapusan data pribadi yang tidak lagi diperlukan, kecuali
                data yang wajib dipertahankan untuk audit keuangan dan hukum.
              </li>
              <li>
                Menarik persetujuan pemrosesan yang bersandar pada persetujuan kapan
                saja.
              </li>
              <li>
                Mengajukan keberatan atas pemrosesan tertentu dan meminta pembatasan
                pemrosesan sesuai ketentuan hukum.
              </li>
              <li>
                Meminta portabilitas data dalam format yang dapat dibaca mesin
                sepanjang secara teknis memungkinkan.
              </li>
              <li>
                Mengajukan pengaduan kepada otoritas pelindungan data pribadi atau
                melalui kontak pengendali data di atas.
              </li>
            </ul>
            <p>
              Permintaan akan dicatat, diverifikasi, dan ditangani sesuai hak,
              pengecualian, serta ketentuan peraturan perundang-undangan yang
              berlaku. Kami akan menjelaskan apabila permintaan tidak dapat
              dipenuhi seluruhnya. Data finansial dan audit log tidak dihapus
              secara paksa bila masih wajib dipertahankan untuk integritas laporan
              dan kewajiban hukum; pembatasan tersebut tidak menghapus hak Anda
              atas data lain yang dapat dipenuhi.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              8. Keamanan dan Pemberitahuan Insiden
            </h2>
            <ul className="list-disc pl-5 mb-3 space-y-2 text-ink-soft">
              <li>
                Kata sandi disimpan sebagai hash Argon2id, bukan teks asli; sesi
                login memakai token yang ditandatangani dan cookie HttpOnly.
              </li>
              <li>
                Akses data dibatasi berbasis peran (RBAC) dan isolasi gudang; query
                wajib difilter <code>warehouse_id</code> dan ditekankan melalui
                Row-Level Security (RLS) di basis data.
              </li>
              <li>
                Nilai uang disimpan sebagai integer rupiah (tidak ada floating
                point) untuk menghindari galat presisi; mutasi finansial memakai
                transaksi ACID dengan penguncian baris.
              </li>
              <li>
                Tidak ada upload KTP, tidak ada form CN manual, dan tidak ada AI
                runtime di aplikasi.
              </li>
              <li>
                Komunikasi dengan server dilindungi TLS/HTTPS di lingkungan produksi.
              </li>
            </ul>
            <p>
              Bila terjadi kegagalan Pelindungan Data Pribadi, kami akan
              menyampaikan pemberitahuan tertulis kepada Subjek Data Pribadi dan
              lembaga yang berwenang paling lambat 3 × 24 jam sejak kegagalan
              diketahui. Pemberitahuan memuat data yang terungkap, waktu dan cara
              terjadinya, serta langkah penanganan dan pemulihan sesuai Pasal 46
              UU PDP.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              9. Berbagi Data dan Pemroses Pihak Ketiga
            </h2>
            <p>
              Kami tidak menjual data pribadi Anda kepada pihak ketiga. Data
              operasional hanya dapat diakses oleh pegawai Hanym dengan hak akses
              yang sesuai dan Owner yang memiliki akses lintas gudang.
            </p>
            <p className="mt-2">
              Aplikasi dapat memakai layanan infrastruktur (misalnya penyedia server
              atau penyimpanan objek arsip) sebagai pemroses yang bekerja berdasarkan
              instruksi kami dengan kewajiban kerahasiaan dan keamanan. Bila terjadi
              transfer data pribadi ke luar wilayah Indonesia, kami akan memastikan
              tingkat pelindungan yang setara sesuai UU PDP. Saat ini font aplikasi
              dimuat mandiri dari server aplikasi, bukan dari layanan font eksternal.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              10. Perubahan Kebijakan Privasi
            </h2>
            <p>
              Kami dapat memperbarui Kebijakan Privasi ini. Perubahan signifikan akan
              diinformasikan melalui aplikasi dan berlaku sejak tanggal pembaruan
              yang tertera di atas.
            </p>
          </section>

          <section className="mb-6">
            <h2 className="font-display font-semibold text-ink text-xl mb-3">
              11. Kontak
            </h2>
            <p>
              Untuk pertanyaan, permintaan akses, koreksi, penghapusan, atau
              pengaduan terkait data pribadi, hubungi{' '}
              <a
                href="mailto:owner@hanyym.id"
                className="text-ink underline underline-offset-2"
              >
                owner@hanyym.id
              </a>{' '}
              atau kontak operasional cabang tempat Anda bekerja.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
