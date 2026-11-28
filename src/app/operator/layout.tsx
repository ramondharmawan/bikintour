import { Button } from "@/components/ui/button"
import { DashboardShell } from "@/components/dashboard-shell"
import { operatorLinks } from "@/components/nav"
import { label } from "@/lib/format"
import { requireOperator } from "@/lib/session"
import { chooseOperator } from "@/server/auth-actions"
import { CsrfField } from "@/components/csrf-field"

export default async function OperatorLayout({ children }: { children: React.ReactNode }) {
  const { ctx, operatorId, membership, asPlatform } = await requireOperator()
  const memberships = ctx?.memberships ?? []
  return (
    <DashboardShell
      title="Operator"
      hint={asPlatform ? "Anda tetap admin. Tindakan tercatat atas akun Anda, bukan sebagai operator." : membership ? `${membership.brand_name} · ${label(membership.status)}` : "Pilih operator"}
      links={operatorLinks}
    >
      {memberships.length > 1 || asPlatform ? (
        <form action={chooseOperator} className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 text-sm">
        <CsrfField />
          <input type="hidden" name="next" value="/operator" />
          <label htmlFor="operator_id">Operator aktif</label>
          <select id="operator_id" name="operator_id" defaultValue={operatorId} className="h-9 rounded-md border bg-background px-2">
            {memberships.map((item) => (
              <option key={item.operator_id} value={item.operator_id}>{item.brand_name}</option>
            ))}
            {asPlatform ? <option value={operatorId}>{operatorId}</option> : null}
          </select>
          <Button type="submit" variant="outline">Ganti</Button>
        </form>
      ) : null}
      {children}
    </DashboardShell>
  )
}
