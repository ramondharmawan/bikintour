# BikinTour

Marketplace tiket boat dan paket tour antar pulau. Ada empat permukaan:

- Situs publik untuk mencari jadwal dan melihat paket.
- Dasbor pelanggan untuk pesanan, pembayaran tercatat, dan kode tiket.
- Dasbor operator untuk profil, armada, rute, jadwal, harga, manifes, check-in, dan settlement.
- Dasbor admin platform untuk mengelola operator, pelabuhan, komisi, refund, dan pencairan.

Data hidup di proyek Supabase cloud yang sudah terhubung. Skema, kebijakan RLS, dan fungsi ada di `supabase/migrations`.

## Menjalankan lokal

```bash
npm install
cp .env.example .env.local
npm run dev
```

Isi `SUPABASE_URL` dan `SUPABASE_ANON_KEY` di `.env.local`. Kunci ini hanya dipakai di server. Jangan memasukkan service role ke aplikasi.

Server pengembangan berjalan di port **4317**.

Akun admin platform yang sudah ada adalah `bikintour@gmail.com`. Masuk dengan kata sandi yang sudah Anda miliki. Aplikasi tidak membuat atau menampilkan kata sandi bawaan.

## Harga

Operator mengisi harga dasar. Platform memotong komisi dari harga itu, tidak menambahkannya diam-diam ke tagihan. Biaya layanan pelanggan ditampilkan di checkout dan menjadi pendapatan platform. Hak operator = harga dasar − komisi, lalu disesuaikan jika ada refund setelah pencairan.

Pembulatan setengah ke atas: `(nominal × basis poin + 5000) / 10000`. Aturan awal: komisi 10%, biaya layanan 5% ditambah Rp2.500 sekali per leg. Snapshot harga disimpan di item pesanan. Perubahan aturan tidak mengubah transaksi lama.

## Email

Verifikasi daftar akun dan undangan tim dikirim lewat Resend. Set `RESEND_API_KEY`, opsional `RESEND_FROM_EMAIL`, dan `APP_BASE_URL` (alamat publik aplikasi untuk tautan di email).

## Paket AI

Halaman `/paket/ai` menyusun itinerary lewat OpenRouter, berpijak pada pelabuhan, paket katalog, dan jadwal boat yang terbit. Butuh akun masuk; maksimal 5 rencana per jam. Set `OPENROUTER_API_KEY` (opsional `OPENROUTER_MODEL`, default `openai/gpt-4o-mini`). Tanpa kunci, aplikasi memakai rencana contoh lokal.

## Bahasa

UI publik mendukung Indonesia, English, dan Русский. Pilih bahasa di header; pilihan disimpan di cookie `bt_lang`.

## Pembayaran dan pencairan

Pembayaran pelanggan dicatat manual oleh admin platform (`platform_manual`). Tidak ada tombol simulasi lunas untuk pelanggan, dan tidak ada payment gateway. Operator tidak dapat menandai pembayaran pelanggan menjadi lunas.

Pencairan ke operator dicatat manual. Status “sudah dibayar” hanya muncul setelah admin mengisi referensi transfer. Tidak ada payout otomatis. Satu item pesanan hanya boleh masuk satu settlement. Refund setelah cair menjadi penyesuaian negatif.

Pesanan yang belum dibayar kedaluwarsa setelah 30 menit dan kursinya dilepas. Jadwal publik memanggil pelepasan itu, dan pg_cron menjalankannya tiap 5 menit.

## Peran

`customer`, `operator_owner`, `operator_staff`, `platform_staff`, `platform_admin`. Satu akun bisa menjadi anggota beberapa operator lewat `operator_memberships`. Batasan diperiksa di fungsi database dan RLS, bukan hanya di menu.

Admin dapat membuat data atas nama operator. Jejak audit menyimpan aktor yang benar-benar masuk. Melihat dasbor operator tidak mengganti aktor menjadi operator.

Dokumen operasional berstatus diunggah sampai admin memeriksanya. Katalog contoh tidak menyatakan dokumen sudah diverifikasi.

Skema `archive` menyimpan katalog dummy yang ada sebelum skema ini. Skema itu tidak dibuka untuk pengunjung.
