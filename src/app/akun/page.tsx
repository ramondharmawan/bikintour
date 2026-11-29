import { orderKindLabel, orderStatusLabel } from "@/lib/checkout"
import { PendingLink as Link } from "@/components/pending-link"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { label, rupiah, whenWita } from "@/lib/format"
import { requireUser } from "@/lib/session"
import { markRead, updateProfile } from "@/server/auth-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function AccountPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, user } = await requireUser()
  let profile: { full_name: string | null; phone: string | null } | null = null
  let bookings: Array<{
    id: string
    code: string
    status: string
    payment_status: string
    total_idr: number
    created_at: string
  }> = []
  let notes: Array<{
    id: string
    title: string
    body: string
    created_at: string
    read_at: string | null
  }> = []
  let orders: Array<{ id: string; code: string; kind: string; title: string; status: string; total_idr: number; paid_idr: number; created_at: string }> = []
  try {
    const [profileRes, bookingRes, noteRes, orderRes] = await Promise.all([
      supabase.from("profiles").select("full_name, phone").eq("id", user.id).maybeSingle(),
      supabase
        .from("bookings")
        .select("id, code, status, payment_status, total_idr, created_at")
        .eq("customer_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("notifications")
        .select("id, title, body, created_at, read_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("orders")
        .select("id, code, kind, title, status, total_idr, paid_idr, created_at")
        .eq("customer_id", user.id)
        .order("created_at", { ascending: false }),
    ])
    orders = orderRes.data ?? []
    profile = profileRes.data
    bookings = bookingRes.data ?? []
    notes = noteRes.data ?? []
  } catch {
    // Halaman akun tetap tampil meski sebagian data gagal dimuat.
  }
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <h1 className="font-display text-4xl">Akun pelanggan</h1>
      <Flash error={query.error} ok={query.ok} />
      <form action={updateProfile} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
        <CsrfField />
        <div><Label htmlFor="full_name">Nama</Label><Input id="full_name" name="full_name" defaultValue={profile?.full_name ?? ""} /></div>
        <div><Label htmlFor="phone">Telepon</Label><Input id="phone" name="phone" defaultValue={profile?.phone ?? ""} /></div>
        <Button type="submit" className="md:col-span-2 w-max">Simpan profil</Button>
      </form>
      <section className="space-y-2">
        <h2 className="font-display text-2xl">Tiket boat</h2>
        {bookings.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada pesanan. <Link className="underline" href="/jadwal">Cari jadwal</Link>.</p> : null}
        {bookings.map((booking) => (
          <Link key={booking.id} href={`/akun/pesanan/${booking.id}`} className="block rounded-2xl border bg-card p-4">
            <p className="font-medium">{booking.code}</p>
            <p className="text-sm">{label(booking.status)} · pembayaran {label(booking.payment_status)} · {rupiah(booking.total_idr)}</p>
            <p className="text-xs text-muted-foreground">{whenWita(booking.created_at)}</p>
          </Link>
        ))}
      </section>
      <section className="space-y-2">
        <h2 className="font-display text-2xl">Pesanan tour &amp; shop</h2>
        {orders.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada pesanan tour atau produk.</p> : null}
        {orders.map((order) => (
          <Link key={order.id} href={`/akun/order/${order.id}`} className="block rounded-2xl border bg-card p-4">
            <p className="font-medium">{order.title}</p>
            <p className="text-sm">{orderKindLabel[order.kind]} · {order.code} · {orderStatusLabel[order.status] ?? order.status} · {rupiah(order.total_idr)}{order.paid_idr > 0 && order.paid_idr < order.total_idr ? ` (dibayar ${rupiah(order.paid_idr)})` : ""}</p>
            <p className="text-xs text-muted-foreground">{whenWita(order.created_at)}</p>
          </Link>
        ))}
      </section>
      <section className="space-y-2">
        <h2 className="font-display text-2xl">Notifikasi</h2>
        {notes.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada notifikasi.</p> : null}
        {notes.map((note) => (
          <form key={note.id} action={markRead} className="rounded-2xl border bg-card p-4 text-sm">
        <CsrfField />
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
