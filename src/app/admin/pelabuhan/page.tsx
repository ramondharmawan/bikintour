import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { label } from "@/lib/format"
import { requirePlatform } from "@/lib/session"
import { reviewPort, savePort } from "@/server/admin-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function PortsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase } = await requirePlatform()
  const [{ data: ports }, { data: requests }] = await Promise.all([
    supabase.from("ports").select("id, name, city, province, code, is_active").order("city"),
    supabase.from("port_requests").select("id, name, city, province, note, status").eq("status", "pending"),
  ])
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Master pelabuhan</h1>
      <Flash error={query.error} ok={query.ok} />
      <form action={savePort} className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-4">
        <CsrfField />
        <Input name="name" placeholder="Nama" required />
        <Input name="city" placeholder="Kota" required />
        <Input name="province" placeholder="Provinsi" />
        <Input name="code" placeholder="Kode" />
        <Button type="submit" className="w-max">Tambah</Button>
      </form>
      <div className="grid gap-2 md:grid-cols-2">
        {(ports ?? []).map((port) => <p key={port.id} className="rounded-xl border bg-card p-3 text-sm">{port.name}, {port.city} · {port.code}</p>)}
      </div>
      {(requests ?? []).map((request) => (
        <form key={request.id} action={reviewPort} className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm">
        <CsrfField />
          <input type="hidden" name="id" value={request.id} />
          <p>{request.name}, {request.city} · {label(request.status)} · {request.note}</p>
          <Input name="note" placeholder="Catatan" />
          <Button name="approve" value="yes" type="submit">Setujui</Button>
          <Button name="approve" value="no" type="submit" variant="outline">Tolak</Button>
        </form>
      ))}
    </div>
  )
}
