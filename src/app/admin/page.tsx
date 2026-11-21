import { requirePlatform } from "@/lib/session"

export const dynamic = "force-dynamic"

export default async function AdminHome() {
  const { supabase } = await requirePlatform()
  const [operators, trips, bookings, pending] = await Promise.all([
    supabase.from("operators").select("id", { count: "exact", head: true }),
    supabase.from("departures").select("id", { count: "exact", head: true }).eq("status", "published"),
    supabase.from("bookings").select("id", { count: "exact", head: true }),
    supabase.from("operators").select("id", { count: "exact", head: true }).eq("status", "pending_review"),
  ])
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Card label="Operator" value={operators.count ?? 0} />
      <Card label="Menunggu tinjauan" value={pending.count ?? 0} />
      <Card label="Jadwal terbit" value={trips.count ?? 0} />
      <Card label="Pesanan" value={bookings.count ?? 0} />
    </div>
  )
}

function Card({ label, value }: { label: string; value: number }) {
  return <div className="rounded-2xl border bg-card p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="text-3xl">{value}</p></div>
}
