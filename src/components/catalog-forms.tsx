import { CsrfField } from "@/components/csrf-field"
import { PassengerFields } from "@/components/passenger-fields"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { adminBooking } from "@/server/booking-actions"
import { saveBoat, saveDeparture, saveFare, saveRoute } from "@/server/fleet-actions"

export function OperatorField({ operators, defaultId }: { operators?: { id: string; brand_name: string }[]; defaultId?: string }) {
  if (!operators) return <input type="hidden" name="operator_id" value={defaultId} />
  return (
    <label className="text-sm">Operator
      <select name="operator_id" defaultValue={defaultId} required className="mt-1 h-10 w-full rounded-md border bg-background px-2">
        {operators.map((operator) => <option key={operator.id} value={operator.id}>{operator.brand_name}</option>)}
      </select>
    </label>
  )
}

export async function BoatForm({ operatorId, back, operators }: { operatorId?: string; back: string; operators?: { id: string; brand_name: string }[] }) {
  return (
    <form action={saveBoat} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
      <CsrfField />
      <input type="hidden" name="back" value={back} />
      <OperatorField operators={operators} defaultId={operatorId} />
      <label className="text-sm">Nama<Input name="name" required /></label>
      <label className="text-sm">Kapasitas<Input name="passenger_capacity" type="number" min={1} required /></label>
      <label className="text-sm md:col-span-2">Deskripsi<Textarea name="description" /></label>
      <label className="text-sm md:col-span-2">Fasilitas, pisahkan koma<Input name="facilities" placeholder="pelampung, toilet" /></label>
      <label className="text-sm">Kebijakan bagasi<Input name="baggage_policy" /></label>
      <label className="text-sm">Informasi keselamatan<Input name="safety_info" /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked /> Aktif</label>
      <Button type="submit" className="w-max">Simpan boat</Button>
    </form>
  )
}

export async function RouteForm({
  operatorId,
  back,
  ports,
  operators,
}: {
  operatorId?: string
  back: string
  ports: { id: string; name: string; city: string }[]
  operators?: { id: string; brand_name: string }[]
}) {
  return (
    <form action={saveRoute} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
      <CsrfField />
      <input type="hidden" name="back" value={back} />
      <OperatorField operators={operators} defaultId={operatorId} />
      <label className="text-sm">Nama rute<Input name="name" required /></label>
      <label className="text-sm">Asal<PortSelect name="origin_port_id" ports={ports} /></label>
      <label className="text-sm">Tujuan<PortSelect name="destination_port_id" ports={ports} /></label>
      <label className="text-sm">Durasi menit<Input name="duration_minutes" type="number" min={1} required /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked /> Aktif</label>
      <Button type="submit" className="w-max">Simpan rute</Button>
    </form>
  )
}

export async function DepartureForm({
  operatorId,
  back,
  boats,
  routes,
  operators,
}: {
  operatorId?: string
  back: string
  boats: { id: string; name: string; operator_id: string; passenger_capacity: number }[]
  routes: { id: string; name: string; operator_id: string }[]
  operators?: { id: string; brand_name: string }[]
}) {
  return (
    <form action={saveDeparture} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
      <CsrfField />
      <input type="hidden" name="back" value={back} />
      <OperatorField operators={operators} defaultId={operatorId} />
      <label className="text-sm">Boat<select name="boat_id" required className="mt-1 h-10 w-full rounded-md border bg-background px-2">{boats.map((boat) => <option key={boat.id} value={boat.id}>{boat.name} · {boat.passenger_capacity}</option>)}</select></label>
      <label className="text-sm">Rute<select name="route_id" required className="mt-1 h-10 w-full rounded-md border bg-background px-2">{routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}</select></label>
      <label className="text-sm">Berangkat (WITA)<Input name="depart_at" type="datetime-local" required /></label>
      <label className="text-sm">Tiba (WITA)<Input name="arrive_at" type="datetime-local" required /></label>
      <label className="text-sm">Kapasitas<Input name="capacity" type="number" min={1} required /></label>
      <label className="text-sm">Kuota jual<Input name="sell_quota" type="number" min={1} required /></label>
      <label className="text-sm">Cutoff jam<Input name="cutoff_hours" type="number" min={0} defaultValue={2} /></label>
      <label className="text-sm">Status<select name="status" className="mt-1 h-10 w-full rounded-md border bg-background px-2"><option value="draft">Draf</option><option value="published">Terbitkan</option></select></label>
      <label className="text-sm md:col-span-2">Catatan<Input name="notes" /></label>
      <Button type="submit" className="w-max">Simpan jadwal</Button>
    </form>
  )
}

export async function FareForm({
  operatorId,
  back,
  routes,
  operators,
}: {
  operatorId?: string
  back: string
  routes: { id: string; name: string }[]
  operators?: { id: string; brand_name: string }[]
}) {
  return (
    <form action={saveFare} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
      <CsrfField />
      <input type="hidden" name="back" value={back} />
      <OperatorField operators={operators} defaultId={operatorId} />
      <label className="text-sm">Rute<select name="route_id" required className="mt-1 h-10 w-full rounded-md border bg-background px-2">{routes.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}</select></label>
      <label className="text-sm">Berlaku dari<Input name="valid_from" type="date" required /></label>
      <label className="text-sm">Sampai<Input name="valid_to" type="date" /></label>
      <label className="text-sm">Dewasa<Input name="adult_price_idr" type="number" min={0} required /></label>
      <label className="text-sm">Anak<Input name="child_price_idr" type="number" min={0} required /></label>
      <label className="text-sm">Bayi<Input name="infant_price_idr" type="number" min={0} required /></label>
      <label className="text-sm md:col-span-2">Kebijakan bayi<Input name="infant_policy" required /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="infant_consumes_seat" /> Bayi memakan kursi</label>
      <label className="text-sm">Maks bayi per dewasa<Input name="max_infants_per_adult" type="number" min={0} max={4} defaultValue={1} /></label>
      <label className="text-sm md:col-span-2">Pembatalan<Textarea name="cancel_policy" required /></label>
      <label className="text-sm md:col-span-2">Reschedule<Textarea name="reschedule_policy" required /></label>
      <Button type="submit" className="w-max">Simpan harga</Button>
    </form>
  )
}

export async function ManualBookingForm({ departures }: { departures: { id: string; label: string }[] }) {
  return (
    <form action={adminBooking} className="space-y-3 rounded-2xl border bg-card p-4">
      <CsrfField />
      <Label>Keberangkatan</Label>
      <select name="departure_id" required className="h-10 w-full rounded-md border bg-background px-2">
        {departures.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <PassengerFields />
      <Label htmlFor="contact_name">Nama kontak</Label>
      <Input id="contact_name" name="contact_name" required />
      <Label htmlFor="contact_email">Email</Label>
      <Input id="contact_email" name="contact_email" type="email" required />
      <Label htmlFor="contact_phone">Telepon</Label>
      <Input id="contact_phone" name="contact_phone" required />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="mark_paid" /> Tandai lunas sebagai pembayaran manual platform</label>
      <Input name="reference" placeholder="Referensi, wajib jika dilunasi" defaultValue="manual-admin" />
      <Button type="submit">Buat pesanan</Button>
    </form>
  )
}

function PortSelect({ name, ports }: { name: string; ports: { id: string; name: string; city: string }[] }) {
  return (
    <select name={name} required className="mt-1 h-10 w-full rounded-md border bg-background px-2">
      {ports.map((port) => <option key={port.id} value={port.id}>{port.name}, {port.city}</option>)}
    </select>
  )
}
