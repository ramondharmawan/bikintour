# Blog: sampul, editor kaya, dan media galeri

## Tujuan

Admin membuat artikel blog dengan satu foto sampul dan isi yang bisa memuat teks tebal, judul, beberapa foto, beberapa video unggahan, dan beberapa video YouTube. Foto sampul serta setiap sisipan bisa diunggah baru atau dipilih dari galeri tanpa mengunggah ulang. Galeri sebagai fitur tidak berubah: tetap satu berkas atau satu YouTube per item.

Form yang ada hanya membuat artikel baru. Mengedit artikel yang sudah tersimpan berada di luar spec ini.

## Data

`blog_posts` mendapat:

- `cover_path text`, boleh kosong. Hanya path foto.
- `body_format text not null default 'plain'`, hanya `plain` atau `json`.

Artikel lama tetap `body_format = 'plain'` dan tetap memakai `media_path`, `media_kind`, serta `youtube_id`. Artikel baru mengisi `body_format = 'json'`, mengosongkan ketiga kolom media lama, dan memakai `cover_path` plus isi JSON.

`body` menyimpan JSON TipTap untuk artikel baru. Batas panjang naik dari 30.000 menjadi 100.000 karakter. Artikel tanpa teks ditolak: dokumen harus memuat setidaknya satu simpul teks yang tidak kosong. Simpul media saja tidak cukup.

JSON yang diterima hanya:

- dokumen
- paragraf
- teks dengan mark tebal, atau tanpa mark
- judul tingkat dua
- foto, dengan atribut `path`
- video unggahan, dengan atribut `path`
- YouTube, dengan atribut `id` 11 karakter

Tautan, miring, daftar, HTML, dan jenis simpul lain ditolak.

Tabel `blog_post_assets` mencatat media di dalam isi artikel:

- `post_id` mengacu ke `blog_posts` dan ikut terhapus bersama artikel
- satu baris untuk setiap path atau ID YouTube yang berbeda pada artikel itu
- path dan ID YouTube tidak diisi bersamaan
- jenis hanya `photo` atau `video`
- baris YouTube memakai jenis `video`

Foto sampul tidak masuk tabel ini. Satu path boleh tampil berkali-kali di dalam isi, tetapi hanya menghasilkan satu baris. Sampul tidak dihitung sebagai sisipan. Jumlah simpul foto, video, dan YouTube di dalam isi paling banyak 20.

Berkas tetap di bucket `content-media`. Batas tetap 25 MB untuk foto dan 50 MB untuk video. Kebijakan baca penyimpanan yang ada tetap berlaku. Tambahannya: pengunjung boleh membaca `cover_path` dan path di `blog_post_assets` hanya jika artikelnya ditampilkan. Draf tetap tertutup, kecuali berkas yang sama memang sudah boleh dibaca karena item galerinya ditampilkan.

## Form admin

Form blog terpisah dari form galeri. Form galeri tetap satu berkas atau satu tautan YouTube.

Form blog berisi judul, foto sampul, editor, tautan terkait, dan centang tampilkan di situs.

Toolbar editor: tebal, judul, sisip foto, sisip video, dan sisip YouTube. Foto dan video baru melewati pemeriksaan yang sudah ada: jenis, ukuran, dan isi berkas. YouTube yang diketik hanya menerima tautan HTTPS yang valid, lalu yang disimpan adalah ID videonya. Sampul hanya menerima foto.

Untuk sampul dan untuk setiap sisipan, admin memilih **Unggah baru** atau **Dari galeri**.

- Sampul dan sisip foto menampilkan foto galeri saja.
- Sisip video menampilkan video berkas galeri saja.
- Sisip YouTube menampilkan YouTube galeri saja.
- Daftar itu mencakup item yang belum ditampilkan di halaman galeri.
- Galeri kosong menampilkan keadaan kosong. Unggah baru tetap bisa dipakai.

## Validasi saat simpan

Server tidak mempercayai JSON dari browser. Path berkas sah bila salah satu syarat ini terpenuhi:

- Berkas baru diunggah pada percobaan simpan ini, lolos pemeriksaan yang sudah ada, dan path-nya milik admin yang sedang masuk.
- Path itu sudah tercatat di `gallery_items.media_path`, dan jenis item galeri cocok dengan pemakaiannya. Sampul dan simpul foto hanya boleh memakai foto. Simpul video hanya boleh memakai video.

ID YouTube sah bila formatnya valid. ID itu boleh berasal dari tautan yang baru diketik atau dari item galeri. Path yang hanya tercatat di artikel blog lain, dan path yang tidak dikenal, ditolak.

Artikel menyimpan path yang sama dengan galeri. Berkas tidak disalin. Path sampul masuk `cover_path`. Setiap path dan ID YouTube di dalam isi masuk `blog_post_assets`. Karena itu artikel yang ditampilkan tetap bisa membuka berkas tersebut walaupun item galerinya belum ditampilkan.

Kalau unggahan atau simpan gagal, artikel tidak tersimpan. Hanya berkas yang baru diunggah pada percobaan itu yang dihapus. Berkas galeri tidak dihapus.

## Tampilan

Daftar blog publik memakai foto sampul bila `cover_path` ada. Artikel lama memakai media lamanya. Cuplikan diambil dari teks paragraf dan judul. JSON tidak ditampilkan mentah.

Halaman artikel baru berurutan: judul, foto sampul bila ada, lalu isi sesuai urutan editor. Foto memakai judul artikel sebagai teks alternatif. Video memakai pemutar yang ada. YouTube memakai sematan `youtube-nocookie` yang ada. Isi digambar sebagai elemen, bukan HTML mentah. Tautan terkait tetap di bawah isi.

Artikel lama tetap: judul, satu media, lalu teks polos.

Daftar admin untuk artikel baru menampilkan foto sampul bila ada. Status tayang dan draf tidak berubah.

## Pengujian

- Artikel baru dengan sampul, teks tebal, judul, dua foto, satu video, dan satu YouTube tampil berurutan di halaman artikel.
- Kartu daftar memakai sampul, dan cuplikannya teks biasa.
- Sampul foto dan video isi bisa dipilih dari galeri, termasuk item galeri yang belum ditampilkan, tanpa unggah ulang.
- Setelah artikel ditampilkan, berkas galeri yang dipilih itu bisa dibuka lewat artikel walaupun item galerinya masih draf.
- Draf artikel tidak membuka berkas barunya kepada pengunjung.
- Artikel lama dan form galeri tetap seperti sekarang.
- Simpan ditolak untuk JSON di luar daftar, isi tanpa teks, lebih dari 20 sisipan, sampul video, path artikel lain, dan path yang tidak dikenal.
- Simpan yang gagal menghapus berkas baru pada percobaan itu dan tidak menghapus berkas galeri.
