import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { label } from "@/lib/format"
import { requirePlatform } from "@/lib/session"
import { createOperator, reviewDocument, setOperatorStatus } from "@/server/admin-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function AdminOperators({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, ctx } = await requirePlatform()
  const isAdmin = ctx?.platform_role === "platform_admin"
  const { data: operators } = await supabase.from("operators").select("id, brand_name, legal_name, status, status_reason, email, phone").order("brand_name")
  const { data: docs } = await supabase.from("operator_documents").select("id, operator_id, file_name, doc_type, status, review_note").order("created_at", { ascending: false }).limit(20)
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Operator</h1>
      <Flash error={query.error} ok={query.ok} />
      {isAdmin ? (
        <form action={createOperator} className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-2">
        <CsrfField />
          <Input name="legal_name" placeholder="Nama badan" required />
          <Input name="brand_name" placeholder="Merek" required />
          <Input name="email" type="email" placeholder="Email" />
          <Input name="phone" placeholder="Telepon" />
          <Textarea name="description" placeholder="Catatan" className="md:col-span-2" />
          <Button type="submit" className="w-max">Buat profil tanpa akun</Button>
        </form>
      ) : null}
      {(operators ?? []).map((operator) => (
        <article key={operator.id} className="space-y-2 rounded-xl border bg-card p-3 text-sm">
          <p className="font-medium">{operator.brand_name}</p>
          <p>{operator.legal_name} · {label(operator.status)} · {operator.email} · {operator.phone}</p>
          {operator.status_reason ? <p>Alasan: {operator.status_reason}</p> : null}
          {isAdmin ? (
            <form action={setOperatorStatus} className="flex flex-wrap gap-2">
        <CsrfField />
              <input type="hidden" name="operator_id" value={operator.id} />
              <select name="status" defaultValue={operator.status} className="h-9 rounded-md border bg-background px-2">
                {["draft", "pending_review", "approved", "rejected", "suspended"].map((status) => <option key={status} value={status}>{label(status)}</option>)}
              </select>
              <Input name="status_reason" placeholder="Alasan jika ditolak atau ditangguhkan" className="max-w-xs" />
              <Button type="submit" variant="outline">Simpan status</Button>
            </form>
          ) : null}
        </article>
      ))}
      <h2 className="font-display text-2xl">Dokumen</h2>
      {(docs ?? []).length === 0 ? <p className="text-sm">Belum ada dokumen. Jangan anggap operator terverifikasi hanya karena profilnya ada.</p> : null}
      {(docs ?? []).map((doc) =>
        isAdmin ? (
          <form key={doc.id} action={reviewDocument} className="grid gap-2 rounded-xl border bg-card p-3 text-sm md:grid-cols-[1fr_160px_1fr_auto]">
        <CsrfField />
            <input type="hidden" name="id" value={doc.id} />
            <p>{doc.file_name} · {doc.doc_type} · {label(doc.status)}</p>
            <select name="status" defaultValue={doc.status === "uploaded" ? "under_review" : doc.status} className="h-9 rounded-md border bg-background px-2">
              <option value="under_review">Sedang diperiksa</option>
              <option value="verified">Sudah diperiksa</option>
              <option value="rejected">Ditolak</option>
            </select>
            <Input name="note" placeholder="Catatan pemeriksaan" defaultValue={doc.review_note ?? ""} />
            <Button type="submit" variant="outline">Simpan</Button>
          </form>
        ) : (
          <p key={doc.id} className="rounded-xl border bg-card p-3 text-sm">
            {doc.file_name} · {doc.doc_type} · {label(doc.status)}
          </p>
        ),
      )}
    </div>
  )
}
