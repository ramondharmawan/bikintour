import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { requireUser } from "@/lib/session"
import { registerOperator } from "@/server/auth-actions"
import { CsrfField } from "@/components/csrf-field"

export default async function PartnerPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { user } = await requireUser("/daftar/mitra")
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-10">
      <h1 className="font-display text-4xl">Ajukan profil operator</h1>
      <p className="text-sm text-muted-foreground">Status awal menunggu tinjauan. Sebelum disetujui, Anda dapat menyiapkan profil dan boat, tetapi tidak dapat menerbitkan keberangkatan.</p>
      <Flash error={query.error} ok={query.ok} />
      <form action={registerOperator} className="space-y-3 rounded-2xl border bg-card p-4">
        <CsrfField />
        <Label htmlFor="legal_name">Nama badan usaha</Label>
        <Input id="legal_name" name="legal_name" required />
        <Label htmlFor="brand_name">Nama merek</Label>
        <Input id="brand_name" name="brand_name" required />
        <Label htmlFor="phone">Telepon operasional</Label>
        <Input id="phone" name="phone" required />
        <Label htmlFor="email">Email operasional</Label>
        <Input id="email" name="email" type="email" required defaultValue={user.email ?? ""} />
        <Label htmlFor="description">Ringkasan layanan</Label>
        <Textarea id="description" name="description" required />
        <Button type="submit">Kirim pengajuan</Button>
      </form>
    </div>
  )
}
