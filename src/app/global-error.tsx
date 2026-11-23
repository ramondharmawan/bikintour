"use client"

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const msg = error.message || ""
  const missing = msg.includes("SUPABASE_URL") || msg.includes("SUPABASE_ANON_KEY")
  const stale = /server action/i.test(msg) || /failed to find/i.test(msg)

  let body = "Terjadi gangguan saat memuat halaman. Muat ulang sebentar lagi."
  if (missing) {
    body =
      "Koneksi Supabase belum tersedia untuk aplikasi ini. Setelah alamat proyek dan kunci publik diisi, muat ulang halaman."
  } else if (stale) {
    body = "Halaman kedaluwarsa setelah pembaruan. Muat ulang lalu coba lagi."
  }

  return (
    <html lang="id">
      <body className="mx-auto max-w-lg px-4 py-16 font-sans text-foreground">
        <h1 className="text-3xl font-semibold">BikinTour belum siap</h1>
        <p className="mt-3 text-sm text-neutral-600">{body}</p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-6 h-10 rounded-md border px-4 text-sm"
        >
          Coba lagi
        </button>
      </body>
    </html>
  )
}
