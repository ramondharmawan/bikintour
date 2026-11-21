import Link from "next/link"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { label, rupiah, whenWita } from "@/lib/format"
import { requireUser } from "@/lib/session"
import { claimAdmin, markRead, updateProfile } from "@/server/actions"

export const dynamic = "force-dynamic"

export default async function AccountPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, user, ctx } = await requireUser()
  const [{ data: profile }, { data: bookings }, { data: notes }] = await Promise.all([
    supabase.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle(),
    supabase.from("bookings").select("id, code, status, payment_status, total_idr, created_at").eq("customer_id", user.id).order("created_at", { ascending: false }),
    supabase.from("notifications").select("id, title, body, created_at, read_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(8),
  ])
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="font-display text-4xl">Akun pelanggan</h1>
      <Flash error={query.error} ok={query.ok} />
      {ctx?.can_claim_admin ? (
        <form action={claimAdmin} className="rounded-2xl border bg-card p-4 text-sm">
          <p>Belum ada admin platform. Klaim ini hanya berhasil untuk akun pertama.</p>
          <Button className="mt-2" type="submit">Jadikan saya admin platform</Button>
        </form>
      ) : null}
      <form action={updateProfile} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
        <div><Label htmlFor="full_name">Nama</Label><Input id="full_name" name="full_name" defaultValue={profile?.full_name ?? ""} /></div>
        <div><Label htmlFor="phone">Telepon</Label><Input id="phone" name="phone" defaultValue={profile?.phone ?? ""} /></div>
        <Button type="submit" className="md:col-span-2 w-max">Simpan profil</Button>
      </form>
      <section className="space-y-2">
        <h2 className="font-display text-2xl">Pesanan</h2>
        {(bookings ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Belum ada pesanan. <Link className="underline" href="/jadwal">Cari jadwal</Link>.</p> : null}
        {(bookings ?? []).map((booking) => (
          <Link key={booking.id} href={`/akun/pesanan/${booking.id}`} className="block rounded-2xl border bg-card p-4">
            <p className="font-medium">{booking.code}</p>
            <p className="text-sm">{label(booking.status)} · pembayaran {label(booking.payment_status)} · {rupiah(booking.total_idr)}</p>
            <p className="text-xs text-muted-foreground">{whenWita(booking.created_at)}</p>
          </Link>
        ))}
      </section>
      <section className="space-y-2">
        <h2 className="font-display text-2xl">Notifikasi</h2>
        {(notes ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Belum ada notifikasi.</p> : null}
        {(notes ?? []).map((note) => (
          <form key={note.id} action={markRead} className="rounded-2xl border bg-card p-4 text-sm">
            <input type="hidden" name="id" value={note.id} />
            <p className="font-medium">{note.title}</p>
            <p>{note.body}</p>
            {!note.read_at ? <Button variant="outline" className="mt-2" type="submit">Tandai dibaca</Button> : null}
          </form>
        ))}
      </section>
    </div>
  )
}
