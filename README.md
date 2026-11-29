# BikinTour

Marketplace tiket boat dan paket tour antar pulau. Ada empat permukaan:

- Situs publik untuk mencari jadwal dan melihat paket.
- Dasbor pelanggan untuk pesanan, pembayaran tercatat, dan kode tiket.
- Dasbor operator untuk profil, armada, rute, jadwal, harga, manifes, check-in, dan settlement.
- Dasbor admin platform untuk mengelola operator, pelabuhan, komisi, refund, dan pencairan.

Data hidup di proyek Supabase cloud yang sudah terhubung. Skema, kebijakan RLS, dan fungsi ada di `supabase/migrations` (file terakhir `security_posture_assert` menegaskan grant/revoke RPC sensitif). Data pelabuhan contoh ada di `supabase/seed.sql`.

## Menjalankan lokal

```bash
npm install
cp .env.example .env.local
npm run dev
```

Isi `SUPABASE_URL` dan `SUPABASE_ANON_KEY` di `.env.local`. Kunci ini hanya dipakai di server. Jangan memasukkan service role ke aplikasi.

Server pengembangan berjalan di port **4317**.

Akun admin platform disiapkan di database (bukan di kode publik). Masuk dengan kredensial yang Anda miliki. Aplikasi tidak membuat atau menampilkan kata sandi bawaan.

## Harga

Operator mengisi harga dasar. Platform memotong komisi dari harga itu, tidak menambahkannya diam-diam ke tagihan. Biaya layanan pelanggan ditampilkan di checkout dan menjadi pendapatan platform. Hak operator = harga dasar − komisi, lalu disesuaikan jika ada refund setelah pencairan.

Pembulatan setengah ke atas: `(nominal × basis poin + 5000) / 10000`. Aturan awal: komisi 10%, biaya layanan 5% ditambah Rp2.500 sekali per leg. Snapshot harga disimpan di item pesanan. Perubahan aturan tidak mengubah transaksi lama.

## Email

Verifikasi daftar akun dan undangan tim dikirim lewat Resend. Set `RESEND_API_KEY`, opsional `RESEND_FROM_EMAIL`, dan `APP_BASE_URL` (alamat publik aplikasi untuk tautan di email).

## Paket AI

Halaman `/paket/ai` menyusun itinerary di server BikinTour dari pelabuhan, paket katalog, dan jadwal boat yang terbit — tanpa mengirim data trip ke pihak ketiga. Butuh akun masuk; maksimal 5 rencana per jam.

## Bahasa

UI publik mendukung Indonesia, English, dan Русский. Pilih bahasa di header; pilihan disimpan di cookie `bt_lang`.

## Domain kustom (`bikintour.com`)

Hosting Cursor Apps memakai subdomain `*.apps.grok.bot` dan **belum mendukung custom domain**. Domain `bikintour.com` perlu diarahkan ke host yang mendukung DNS sendiri (disarankan **Vercel** untuk Next.js ini).

### Deploy ke Vercel

1. Import repo ini di [Vercel](https://vercel.com/new) (Framework: Next.js, root project).
2. Set environment variables yang sama seperti lokal / Cursor: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, dan `APP_BASE_URL=https://bikintour.com`.
3. Di Vercel → Project → Settings → Domains, tambahkan `bikintour.com` dan `www.bikintour.com`.
4. Di registrar domain, ikuti record yang ditampilkan Vercel (biasanya apex A/ALIAS + `www` CNAME).
5. Di Supabase → Authentication → URL Configuration, set Site URL `https://bikintour.com` dan tambahkan Redirect URL `https://bikintour.com/**`.
6. Di Resend, verifikasi domain `bikintour.com` lalu set `RESEND_FROM_EMAIL` memakai alamat di domain itu.
7. Di Cursor Apps → Secrets, ubah nilai `APP_BASE_URL` ke `https://bikintour.com` jika tautan email masih memakai hosting Cursor; setelah produksi penuh di Vercel, cukup secret di Vercel.

Link preview Cursor (`bikintour.apps.grok.bot`) tetap bisa dipakai untuk uji cepat agent; produksi publik sebaiknya lewat `bikintour.com`.

## Pembayaran dan pencairan

Pelanggan membayar lewat **PayPal** atau **transfer bank manual** untuk tiket boat, paket tour, tour AI, dan produk shop "jual langsung" (migrasi `checkout_payments`). Nominal tagihan dihitung di database (`start_checkout_payment`), bukan dari browser.

- PayPal tidak mendukung IDR, jadi tagihan dikonversi ke USD dengan kurs yang diatur admin di `/admin/pembayaran`; kurs disimpan sebagai snapshot per pembayaran. Capture dilakukan di server (`/api/paypal/return`) dan nominal USD dicocokkan sebelum pesanan ditandai lunas. Set `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENV` (`sandbox`/`live`).
- Transfer: pelanggan mengunggah bukti (bucket privat `payment-proofs`), admin menyetujui atau menolak. Tiket boat yang buktinya sedang diperiksa tidak kedaluwarsa.
- Paket tour dan tour AI: pilih bayar penuh atau DP 20% (dibulatkan ke atas); sisa dilunasi setelah tour selesai, online atau dicatat admin (tunai/transfer).
- Harga paket = `price_idr` × peserta. Tour AI = indikasi total rencana untuk jumlah peserta di rencana; kursi boat di rencana tidak otomatis dipesan.

Operator tidak dapat menandai pembayaran pelanggan menjadi lunas.

Pencairan ke operator dicatat manual. Status “sudah dibayar” hanya muncul setelah admin mengisi referensi transfer. Tidak ada payout otomatis. Satu item pesanan hanya boleh masuk satu settlement. Refund setelah cair menjadi penyesuaian negatif.

Pesanan yang belum dibayar kedaluwarsa setelah 30 menit dan kursinya dilepas. Jadwal publik memanggil pelepasan itu, dan pg_cron menjalankannya tiap 5 menit.

## Peran

`customer`, `operator_owner`, `operator_staff`, `platform_staff`, `platform_admin`. Satu akun bisa menjadi anggota beberapa operator lewat `operator_memberships`. Batasan diperiksa di fungsi database dan RLS, bukan hanya di menu.

Admin dapat membuat data atas nama operator. Jejak audit menyimpan aktor yang benar-benar masuk. Melihat dasbor operator tidak mengganti aktor menjadi operator.

Dokumen operasional berstatus diunggah sampai admin memeriksanya. Katalog contoh tidak menyatakan dokumen sudah diverifikasi.

Skema `archive` menyimpan katalog dummy yang ada sebelum skema ini. Skema itu tidak dibuka untuk pengunjung.
