"use client"

export default function AppError({ error }: { error: Error }) {
  const missing = error.message.includes("SUPABASE_URL")
  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      <h1 className="font-display text-4xl">BikinTour belum terhubung</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        {missing
          ? "Alamat proyek dan kunci publik Supabase belum tersedia untuk aplikasi ini. Setelah keduanya diisi, muat ulang halaman."
          : "Terjadi gangguan saat memuat data. Muat ulang sebentar lagi."}
      </p>
    </div>
  )
}
