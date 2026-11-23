import { requirePlatform } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function AdminHome() {
  const { supabase } = await requirePlatform()
  let operatorCount = 0
  let pendingCount = 0
  let tripCount = 0
  let bookingCount = 0
  try {
    const [operators, trips, bookings, pending] = await Promise.all([
      supabase.from("operators").select("id", { count: "exact", head: true }),
      supabase.from("departures").select("id", { count: "exact", head: true }).eq("status", "published"),
      supabase.from("bookings").select("id", { count: "exact", head: true }),
      supabase.from("operators").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
    ])
    operatorCount = operators.count ?? 0
    pendingCount = pending.count ?? 0
    tripCount = trips.count ?? 0
    bookingCount = bookings.count ?? 0
  } catch {
    // Tampilkan nol jika agregat gagal — jangan jatuhkan error boundary.
  }
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Card label="Operator" value={operatorCount} />
      <Card label="Menunggu tinjauan" value={pendingCount} />
      <Card label="Jadwal terbit" value={tripCount} />
      <Card label="Pesanan" value={bookingCount} />
    </div>
  )
}

function Card({ label, value }: { label: string; value: number }) {
  return <div className="rounded-2xl border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="text-3xl">{value}</p></div>
}
