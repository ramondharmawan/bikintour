import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { whenWita } from "@/lib/format"
import { requireOperator } from "@/lib/session"
import { checkIn } from "@/server/booking-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function CheckInPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, operatorId } = await requireOperator()
  const { data: trips } = await supabase.from("departures").select("id, depart_at").eq("operator_id", operatorId).order("depart_at")
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Check-in</h1>
      <p className="text-sm text-muted-foreground">Validasi memeriksa operator, keberangkatan, status tiket, dan menolak pemakaian kedua. Pindai QR lalu tempel kodenya, atau ketik kode tiket.</p>
      <Flash error={query.error} ok={query.ok} />
      <form action={checkIn} className="grid gap-3 rounded-2xl border bg-card p-4">
        <CsrfField />
        <select name="departure_id" required className="h-10 rounded-md border bg-background px-2">
          {(trips ?? []).map((trip) => <option key={trip.id} value={trip.id}>{whenWita(trip.depart_at)}</option>)}
        </select>
        <Input name="ticket_code" placeholder="Kode tiket" required />
        <input type="hidden" name="method" value="code" />
        <Button type="submit" className="w-max">Validasi</Button>
      </form>
    </div>
  )
}
