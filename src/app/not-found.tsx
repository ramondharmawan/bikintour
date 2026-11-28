import { PendingLink as Link } from "@/components/pending-link"

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <h1 className="font-display text-4xl">Halaman tidak ada</h1>
      <p className="mt-2 text-sm text-muted-foreground">Jadwal mungkin sudah tidak dipublikasikan, atau tautannya salah.</p>
      <Link href="/jadwal" className="mt-4 inline-block underline">Kembali ke jadwal</Link>
    </div>
  )
}
