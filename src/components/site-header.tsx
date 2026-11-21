import Link from "next/link"
import { signOut } from "@/server/actions"
import { brand } from "@/lib/brand"
import { getSession } from "@/lib/session"
import { Button } from "@/components/ui/button"

const publicLinks = [
  { href: "/jadwal", label: "Jadwal boat" },
  { href: "/paket", label: "Paket tour" },
  { href: "/paket/ai", label: "Paket AI" },
  { href: "/daftar/mitra", label: "Jadi mitra" },
]

export async function SiteHeader() {
  const { user, ctx } = await getSession()
  const accountLinks = [
    ...(user ? [{ href: "/akun", label: "Akun" }] : []),
    ...((ctx?.memberships?.length ?? 0) > 0 || ctx?.platform_role ? [{ href: "/operator", label: "Operator" }] : []),
    ...(ctx?.platform_role ? [{ href: "/admin", label: "Admin" }] : []),
  ]
  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/" className="font-display text-2xl leading-none tracking-tight text-sea">
          {brand.name}
        </Link>
        <nav className="hidden items-center gap-4 text-sm md:flex">
          {publicLinks.map((link) => (
            <Link key={link.href} href={link.href}>{link.label}</Link>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 md:flex">
          <AccountActions user={Boolean(user)} links={accountLinks} />
        </div>
        <details className="relative ml-auto md:hidden">
          <summary className="cursor-pointer list-none rounded-md border px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
            Menu
          </summary>
          <nav className="absolute right-0 z-40 mt-2 flex w-52 flex-col gap-1 rounded-xl border bg-background p-2 shadow-lg">
            {publicLinks.map((link) => (
              <Link key={link.href} href={link.href} className="rounded-lg px-2 py-2 text-sm hover:bg-secondary">
                {link.label}
              </Link>
            ))}
            {accountLinks.map((link) => (
              <Link key={link.href} href={link.href} className="rounded-lg px-2 py-2 text-sm hover:bg-secondary">
                {link.label}
              </Link>
            ))}
            {user ? (
              <form action={signOut}>
                <button className="w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-secondary" type="submit">Keluar</button>
              </form>
            ) : (
              <Link href="/masuk" className="rounded-lg px-2 py-2 text-sm hover:bg-secondary">Masuk</Link>
            )}
          </nav>
        </details>
      </div>
    </header>
  )
}

function AccountActions({ user, links }: { user: boolean; links: { href: string; label: string }[] }) {
  return (
    <>
      {links.map((link) => (
        <Button key={link.href} variant="ghost" asChild><Link href={link.href}>{link.label}</Link></Button>
      ))}
      {user ? (
        <form action={signOut}>
          <Button variant="outline" type="submit">Keluar</Button>
        </form>
      ) : (
        <>
          <Button variant="ghost" asChild><Link href="/masuk">Masuk</Link></Button>
          <Button asChild><Link href="/daftar">Daftar</Link></Button>
        </>
      )}
    </>
  )
}
