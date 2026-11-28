import { PendingLink as Link } from "@/components/pending-link"
import { Button } from "@/components/ui/button"
import { DashboardShell } from "@/components/dashboard-shell"
import { adminLinks } from "@/components/nav"
import { requirePlatform } from "@/lib/session"
import { chooseOperator } from "@/server/auth-actions"
import { CsrfField } from "@/components/csrf-field"

const ADMIN_ONLY_HREFS = new Set([
  "/admin/booking",
  "/admin/settlement",
  "/admin/perubahan",
  "/admin/audit",
])

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { supabase, ctx } = await requirePlatform()
  const isAdmin = ctx?.platform_role === "platform_admin"
  const links = isAdmin ? adminLinks : adminLinks.filter((link) => !ADMIN_ONLY_HREFS.has(link.href))
  let operators: Array<{ id: string; brand_name: string }> = []
  try {
    const { data } = await supabase.from("operators").select("id, brand_name").order("brand_name")
    operators = data ?? []
  } catch {
    operators = []
  }
  return (
    <DashboardShell title="Admin" hint={`Masuk sebagai ${ctx?.platform_role}. Bukan menyamar menjadi operator.`} links={links}>
      {isAdmin && operators.length > 0 ? (
        <form action={chooseOperator} className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3 text-sm">
          <CsrfField />
          <input type="hidden" name="next" value="/operator" />
          <label htmlFor="operator_id">Lihat data operator</label>
          <select id="operator_id" name="operator_id" className="h-9 rounded-md border bg-background px-2">
            {operators.map((operator) => (
              <option key={operator.id} value={operator.id}>
                {operator.brand_name}
              </option>
            ))}
          </select>
          <Button type="submit" variant="outline">Buka dashboard operator</Button>
          <Link href="/admin/operator" className="underline">
            Kelola dari sini
          </Link>
        </form>
      ) : null}
      {children}
    </DashboardShell>
  )
}
