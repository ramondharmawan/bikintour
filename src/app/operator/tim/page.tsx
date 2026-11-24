import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { label } from "@/lib/format"
import { requireOperator } from "@/lib/session"
import { inviteMember } from "@/server/admin-actions"
import { CsrfField } from "@/components/csrf-field"

export const dynamic = "force-dynamic"

export default async function TeamPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams
  const { supabase, operatorId, membership, asPlatform } = await requireOperator()
  const canInviteOwner = asPlatform || membership?.role === "operator_owner"
  const { data: members } = await supabase.from("operator_memberships").select("id, role, user_id, permissions").eq("operator_id", operatorId)
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Tim</h1>
      <p className="text-sm text-muted-foreground">
        Undang dengan tautan. Penerima harus masuk memakai email yang sama. Undangan pemilik hanya untuk pemilik atau admin platform.
      </p>
      <Flash error={query.error} ok={query.ok} />
      <form action={inviteMember} className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-[1fr_180px_auto]">
        <CsrfField />
        <input type="hidden" name="operator_id" value={operatorId} />
        <Input name="email" type="email" required placeholder="email staf" />
        <select name="role" className="h-10 rounded-md border bg-background px-2">
          <option value="operator_staff">Staf</option>
          {canInviteOwner ? <option value="operator_owner">Pemilik</option> : null}
        </select>
        <Button type="submit">Buat undangan</Button>
      </form>
      {(members ?? []).map((member) => (
        <p key={member.id} className="text-sm">{label(member.role)} · {member.user_id}</p>
      ))}
    </div>
  )
}
