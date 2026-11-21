"use client"

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const missing = error.message.includes("SUPABASE_URL") || error.message.includes("SUPABASE_ANON_KEY")
  return (
    <html lang="id">
      <body className="mx-auto max-w-lg px-4 py-16 font-sans text-foreground">
        <h1 className="text-3xl font-semibold">BikinTour belum siap</h1>
        <p className="mt-3 text-sm text-neutral-600">
          {missing
            ? "Koneksi Supabase belum tersedia untuk aplikasi ini. Setelah alamat proyek dan kunci publik diisi, muat ulang halaman."
            : "Terjadi gangguan saat memuat halaman. Muat ulang sebentar lagi."}
        </p>
      </body>
    </html>
  )
}
