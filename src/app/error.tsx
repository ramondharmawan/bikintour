"use client"

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const msg = error.message || ""
  const missing = msg.includes("SUPABASE_URL") || msg.includes("SUPABASE_ANON_KEY")
  const stale =
    /server action/i.test(msg) ||
    /failed to find/i.test(msg) ||
    /failed to find server action/i.test(msg)

  let body =
    "Terjadi gangguan saat memuat data. Muat ulang sebentar lagi."
  if (missing) {
    body =
      "Alamat proyek dan kunci publik Supabase belum tersedia untuk aplikasi ini. Setelah keduanya diisi, muat ulang halaman."
  } else if (stale) {
    body =
      "Halaman kedaluwarsa setelah pembaruan. Muat ulang halaman (Ctrl/Cmd+Shift+R), lalu masuk lagi."
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      <h1 className="font-display text-4xl">BikinTour belum terhubung</h1>
      <p className="mt-3 text-sm text-muted-foreground">{body}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="h-10 rounded-md border px-4 text-sm"
        >
          Coba lagi
        </button>
        <a href="/masuk" className="inline-flex h-10 items-center rounded-md bg-sea px-4 text-sm text-primary-foreground">
          Ke halaman masuk
        </a>
      </div>
    </div>
  )
}
