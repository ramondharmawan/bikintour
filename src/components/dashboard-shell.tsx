import { PendingLink as Link } from "@/components/pending-link"

export function DashboardShell({
  title,
  hint,
  links,
  children,
}: {
  title: string
  hint?: string
  links: { href: string; label: string }[]
  children: React.ReactNode
}) {
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 md:grid-cols-[220px_1fr]">
      <aside className="h-max rounded-2xl border bg-card p-3">
        <p className="px-2 font-display text-2xl">{title}</p>
        {hint ? <p className="px-2 pb-2 text-xs text-muted-foreground">{hint}</p> : null}
        <nav className="flex gap-1 overflow-x-auto md:flex-col">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="rounded-lg px-2 py-1.5 text-sm hover:bg-secondary">
              {link.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="space-y-4">{children}</div>
    </div>
  )
}
