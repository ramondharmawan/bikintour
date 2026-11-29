# BikinTour — konteks untuk AI

> Catatan serah-terima yang dapat dibuka di Obsidian. Terakhir diperiksa: 29 November 2026. Ini adalah peta awal, bukan pengganti pemeriksaan kode dan status Git terkini.

## Cara menggunakan

Pada awal sesi baru, minta AI membaca file ini dan `README.md`, lalu periksa `git status --short` dan perubahan terbaru. Baca hanya file yang relevan dengan tugas; verifikasi fakta yang mungkin sudah berubah. Pada akhir sesi, perbarui bagian **Serah-terima sesi** dengan pekerjaan, keputusan, pengujian, dan langkah berikutnya. Jangan mencatat kredensial, token, atau isi `.env.local`.

Contoh instruksi untuk AI berikutnya:

> Baca `docs/BikinTour-Konteks-AI.md` dan `README.md`, periksa status Git, lalu lanjutkan dari bagian serah-terima. Perbarui catatan setelah selesai.

## Gambaran aplikasi

BikinTour adalah marketplace tiket boat dan paket tour antar pulau. Permukaannya meliputi situs publik, akun pelanggan, dasbor operator, dan dasbor admin platform. Aturan produk dan operasional yang lebih rinci ada di `README.md`.

## Teknologi dan menjalankan

- Next.js 15 App Router, React 19, TypeScript, Tailwind CSS 4, komponen Radix/shadcn.
- Supabase untuk database, autentikasi, RLS, dan fungsi database; Resend untuk email. Ada integrasi OpenRouter di kode; periksa implementasi sebelum mengasumsikan penggunaannya.
- `npm install`, salin `.env.example` ke `.env.local`, isi konfigurasi yang diperlukan, lalu `npm run dev` di `http://127.0.0.1:4317`.
- Pemeriksaan yang tersedia: `npm run lint` dan `npm run build`. Tidak ada skrip test pada `package.json` saat catatan dibuat.
- Variabel lingkungan dan petunjuk ada di `.env.example` dan `README.md`; jangan menyalin nilai rahasia ke catatan atau repositori.

## Peta kode

- `src/app/`: route App Router. Publik: `/`, `/jadwal`, `/paket`, `/paket/ai`; pelanggan: `/akun`; operator: `/operator`; admin: `/admin`; juga route autentikasi, undangan, dan verifikasi.
- `src/server/`: server actions untuk autentikasi, AI, armada, booking, admin, dan pemulihan sandi.
- `src/lib/`: klien Supabase, sesi, CSRF, email, OpenRouter, dan utilitas lainnya.
- `src/components/`: komponen bersama, form, shell dasbor, navigasi, dan UI.
- `src/i18n/`: konfigurasi dan kamus bahasa Indonesia, Inggris, dan Rusia; pilihan disimpan dalam cookie `bt_lang`.
- `src/middleware.ts` dan `src/lib/supabase/middleware.ts`: middleware dan sesi; periksa keduanya saat mengubah autentikasi.
- `supabase/migrations/`: skema, fungsi, RLS, dan perubahan database; `supabase/seed.sql`: contoh data. Migrasi bernama paling akhir saat diperiksa adalah `20261128160000_allow_anon_package_read.sql`.

## Aturan penting

- Pembayaran dan pencairan dicatat manual oleh admin; jangan mengasumsikan payment gateway atau payout otomatis sudah tersedia.
- Harga dasar, komisi, biaya layanan, snapshot harga, refund, dan masa berlaku pesanan dijelaskan dalam README. Perubahan terkait keuangan perlu memeriksa fungsi database dan kebijakan akses, bukan hanya UI.
- Peran meliputi customer, operator owner/staff, dan platform staff/admin. Akses ditegakkan juga di database melalui fungsi dan RLS; satu akun dapat menjadi anggota beberapa operator.
- README menyatakan itinerary `/paket/ai` disusun di server dari data katalog dan jadwal, dengan batas 5 rencana per jam. Verifikasi implementasi aktual sebelum mengubah alur AI.
- Jangan menganggap README selalu mutakhir; jika dokumentasi dan kode berbeda, telusuri implementasi dan migrasi terkait, lalu perbarui dokumentasi sesuai bukti.

## Serah-terima sesi

### Kondisi saat catatan dibuat

- Commit Git terakhir yang diperiksa: `bf56eb3` — “Ganti pemilih bahasa menjadi dropdown.”
- Working tree bersih sebelum file catatan ini dibuat.
- Catatan ini dibuat dari pemeriksaan struktur proyek, `package.json`, `.env.example`, dan `README.md`; fungsi aplikasi dan layanan cloud belum diuji dalam sesi ini.
- Tidak ada tugas pengembangan lanjutan yang sudah ditetapkan.

### Template untuk sesi berikutnya

Salin dan isi di bagian atas riwayat di bawah ini:

```text
Tanggal:
Tujuan:
Hasil dan keputusan:
File penting yang berubah:
Pengujian dan hasil:
Yang belum selesai / kendala:
Langkah berikutnya:
```

### Riwayat sesi

Tambahkan ringkasan terbaru di sini. Simpan ringkasan singkat dan hapus atau arsipkan informasi usang jika diperlukan.

#### Checkout & pembayaran PayPal / transfer — 29 November 2026

- Migrasi `20261129140000_checkout_payments.sql` (**belum diterapkan**, wajib setelah `shop_products`): `payment_settings` (kurs IDR/USD, rekening, toggle metode), `orders` (paket tour, tour AI, shop jual langsung), `checkout_payments`, bucket privat `payment-proofs`, kolom `sale_mode/stock/shipping_flat_idr` di `shop_products`, dan `expire_unpaid_bookings` versi baru (tidak mengedaluwarsakan tiket yang buktinya sedang diperiksa).
- Keputusan pemilik: PayPal dalam USD dengan kurs dari admin; transfer manual tetap batas 30 menit untuk tiket boat (unggah bukti menahan kursi); DP 20% untuk paket/tour AI, sisa dilunasi setelah tour selesai; Shop eksternal tetap link, ditambah mode jual langsung dengan stok dan ongkir flat.
- Fungsi: `create_order`, `start_checkout_payment`, `submit_transfer_proof`, `review_checkout_payment`, `admin_record_payment`, `admin_set_order_status`, `cancel_own_order` (authenticated, cek peran di dalam); `attach_paypal_order`, `settle_paypal_payment` (service_role); `apply_checkout_payment` internal. PayPal capture di `/api/paypal/return`; bila capture sukses tetapi pelunasan gagal, status `needs_review` untuk ditinjau/refund admin.
- UI: form checkout di `/paket/[slug]`, `/paket/ai/[id]`, `/shop/[slug]`; panel bayar di `/akun/pesanan/[id]` dan `/akun/order/[id]`; admin `/admin/pembayaran`.
- Diuji: migrasi baru + skenario keuangan pada Postgres lokal dengan stub skema (DP→pelunasan, PayPal nominal salah, idempotensi settle, akses lintas pelanggan, kedaluwarsa, stok, hak eksekusi). Migrasi lama di repo tidak bisa direplay dari nol (mis. `schema_02_bookings_finance_a.sql` terpotong). Belum diuji: PayPal sandbox nyata, unggah bukti ke Storage, dan migrasi di Supabase cloud.

#### Shop produk eksternal + isi otomatis AI — 29 November 2026

- Tabel `shop_products` (migrasi `20261129120000_shop_products.sql`, **belum diterapkan** ke Supabase) dengan RLS seperti blog; policy `content_media_select` dibuat ulang agar gambar produk tayang bisa dibaca publik.
- Admin `/admin/shop`: tempel URL produk → `extractProductFromUrl` membaca halaman (JSON-LD, OpenGraph, `<img>`, teks) lewat `src/lib/safe-fetch.ts` (blok IP privat/port non-standar, cek ulang tiap redirect, batas ukuran/waktu), lalu OpenRouter menulis listing berbahasa Indonesia (`src/lib/product-extract.ts`). Gambar AI dibatasi ke kandidat dari halaman; harga AI hanya diterima bila angkanya ada di halaman. Tanpa kunci AI, form diisi dari metadata.
- Saat simpan, gambar eksternal diunduh, dicek signature-nya, dan disalin ke bucket `content-media` (maks 6, 8 MB per gambar). Produk referral wajib `referral_url`; tombol beli memakai referral (rel `sponsored`) atau `source_url`. Ada edit, terbitkan/draf, dan hapus.
- Publik: `/shop` dan `/shop/[slug]` dengan label afiliasi. Lint (hanya peringatan `<img>`), `tsc`, dan build berhasil; penjaga SSRF dan ekstraksi metadata diuji pada halaman nyata. Jalur OpenRouter, upload gambar ke storage, dan RLS belum diuji end-to-end (tidak ada kunci AI lokal, migrasi belum diterapkan). Situs yang merender produk dengan JavaScript atau memblokir bot (mis. sebagian marketplace) bisa gagal dibaca; admin dapat mengisi manual.

#### Blog dan galeri — 29 November 2026

- Dibuat halaman admin dan publik untuk artikel blog dan galeri foto/video. Media memakai bucket Supabase `content-media`; migrasi `20261129032855_blog_gallery.sql` telah diterapkan di Supabase pada 29 November 2026.
- `npm run lint` berhasil dengan dua peringatan; `npx tsc --noEmit` dan `npm run build` berhasil. Migrasi telah diterapkan; struktur RLS dan bucket privat telah diperiksa, tetapi alur upload dan hak akses secara menyeluruh belum diuji, dan aplikasi belum di-deploy. Upload dibatasi 4 MB per file; artikel menerima satu foto atau video, tautan opsional, dan status draf/tayang. Media disimpan di bucket privat dengan kebijakan RLS untuk status tayang dan akses staf; route media menghindari caching dan unggahan memeriksa signature file. Kebijakan ini belum diuji terhadap database nyata. Belum ada fitur edit atau hapus konten.

#### Tinjauan keamanan blog dan galeri — 29 November 2026

- Bucket media diubah menjadi privat dengan RLS untuk media tayang atau staf; file dilayani melalui route server tanpa cache. Upload memeriksa signature jenis file. Migrasi diterapkan; struktur kebijakan telah diperiksa, tetapi akses draf dan publik perlu diuji secara menyeluruh sebelum produksi.
- `npm audit fix` memperbarui dependensi kompatibel; Next.js memakai override PostCSS 8.5.33 untuk advisori pada versi bawaannya. Periksa ulang audit dan build saat perubahan selanjutnya.

#### Penerapan migrasi — 29 November 2026

- Migrasi `blog_gallery` diterapkan pada proyek Supabase BikinTour (versi remote 20261129032855); nama file lokal diselaraskan. RLS aktif di kedua tabel dan bucket `content-media` privat dengan batas 4 MB. Upload dan akses aktual belum diuji end-to-end; kode belum di-deploy.
- Security Advisor Supabase juga melaporkan sejumlah temuan pada view, fungsi dan konfigurasi yang sudah ada; perlu audit kontekstual, bukan dianggap semuanya eksploitabel.

#### YouTube dan unggah besar — 29 November 2026

- Blog/galeri menerima tautan YouTube dan memakai iframe youtube-nocookie. Unggahan memakai TUS dan URL bertanda tangan; foto dibatasi 25 MiB dan video 500 MiB di aplikasi. Media dikirim melalui route streaming dengan dukungan Range.
- Migrasi `20261129033303_content_youtube_upload.sql` telah diterapkan. Organisasi Supabase saat ini Free, sehingga batas global tidak dapat melebihi 50 MB; bucket disetel 50 MiB. Untuk 500 MiB, perlu paket yang mendukung, menaikkan batas global Storage, lalu menaikkan batas bucket. Jangan mengklaim unggahan 500 MB saat ini aktif.
- Build dan pemeriksaan TypeScript/lint berhasil; validasi URL YouTube dan signature berkas diuji. Uji transaksi database menunjukkan draf blog/galeri tersembunyi bagi anon dan konten tayang dapat dibaca. Unggah TUS dan pemutaran belum diuji end-to-end dengan akun admin; kode belum di-deploy.
- Security Advisor melaporkan view public_departures dan public_boat_images sebagai security definer; definisi yang diperiksa memfilter data publik, tetapi fungsi dan view tersebut perlu audit lebih mendalam sebelum mengubah mode akses. Advisor juga melaporkan fungsi search_path mutable serta leaked-password protection yang mati. Jangan otomatis mencabut izin RPC tanpa memeriksa alur aplikasi.

#### Batas video Supabase Free — 29 November 2026

- Batas video di validasi klien dan server disesuaikan menjadi 50 MiB; foto tetap 25 MiB. Bucket sudah disetel 50 MiB. Batas global proyek Storage masih perlu diverifikasi dalam pengaturan Supabase jika unggahan ditolak.

#### Identitas visual — 29 November 2026

- Logo kapal dan ombak serta favicon tersedia di `public/brand/`; favicon ICO disediakan di `public/favicon.ico`. Komponen `src/components/brand-logo.tsx` menampilkan identitas di header dan footer.

#### Revisi identitas visual

- Logo dan favicon memakai burung kolibri dengan palet oranye, menggantikan simbol kapal. Versi SVG, favicon ICO, dan ikon Apple disimpan di `public/brand/` dan `public/favicon.ico`.
