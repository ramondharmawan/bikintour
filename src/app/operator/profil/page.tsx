import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { label } from "@/lib/format"
import { requireOperator } from "@/lib/session"
import { saveOperatorProfile } from "@/server/fleet-actions"
import { uploadDocument } from "@/server/admin-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function OperatorProfile({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, operatorId } = await requireOperator()
  const { data: operator } = await supabase.from("operators").select("*").eq("id", operatorId).maybeSingle()
  const { data: docs } = await supabase.from("operator_documents").select("id, doc_type, file_name, status, review_note, created_at").eq("operator_id", operatorId).order("created_at", { ascending: false })
  if (!operator) return <p>Operator tidak ditemukan atau tidak dapat diakses.</p>
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Profil bisnis</h1>
      <Flash error={query.error} ok={query.ok} />
      <form action={saveOperatorProfile} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
        <CsrfField />
        <input type="hidden" name="operator_id" value={operatorId} />
        <Field name="legal_name" label="Nama badan" defaultValue={operator.legal_name} />
        <Field name="brand_name" label="Merek" defaultValue={operator.brand_name} />
        <Field name="email" label="Email" defaultValue={operator.email ?? ""} />
        <Field name="phone" label="Telepon" defaultValue={operator.phone ?? ""} />
        <Field name="whatsapp" label="WhatsApp" defaultValue={operator.whatsapp ?? ""} />
        <Field name="address" label="Alamat" defaultValue={operator.address ?? ""} />
        <div className="md:col-span-2"><Label htmlFor="description">Deskripsi</Label><Textarea id="description" name="description" defaultValue={operator.description ?? ""} /></div>
        <div className="md:col-span-2">
          <Label htmlFor="google_place_id">Google Place ID</Label>
          <Input id="google_place_id" name="google_place_id" defaultValue={operator.google_place_id ?? ""} placeholder="ChIJ..." />
          <p className="mt-1 text-xs text-muted-foreground">Dari Google Business Profile. Dipakai untuk tautan tulis ulasan di Google. Kosongkan jika tidak ada.</p>
        </div>
        <Button type="submit" className="w-max">Simpan</Button>
      </form>
      <section className="space-y-3 rounded-2xl border bg-card p-4">
        <h2 className="font-medium">Dokumen operasional</h2>
        <p className="text-sm text-muted-foreground">Berkas disimpan privat. Mengunggah tidak berarti sudah diverifikasi.</p>
        <form action={uploadDocument} className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
        <CsrfField />
          <input type="hidden" name="operator_id" value={operatorId} />
          <Input name="doc_type" placeholder="Jenis, misalnya asuransi" required />
          <Input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required />
          <Button type="submit">Unggah</Button>
        </form>
        {(docs ?? []).length === 0 ? <p className="text-sm">Belum ada dokumen.</p> : null}
        {(docs ?? []).map((doc) => (
          <p key={doc.id} className="text-sm">{doc.file_name} · {doc.doc_type} · {label(doc.status)}{doc.review_note ? ` · ${doc.review_note}` : ""}</p>
        ))}
      </section>
    </div>
  )
}

function Field({ name, label: text, defaultValue }: { name: string; label: string; defaultValue?: string }) {
  return <div><Label htmlFor={name}>{text}</Label><Input id={name} name={name} defaultValue={defaultValue} required={name === "legal_name" || name === "brand_name"} /></div>
}
