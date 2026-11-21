import Link from "next/link"
import { signOut } from "@/server/actions"
import { brand } from "@/lib/brand"
import { getSession } from "@/lib/session"
import { Button } from "@/components/ui/button"

export async function SiteHeader() {
  const { user, ctx } = await getSession()
  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/" className="font-display text-2xl leading-none tracking-tight text-sea">
          {brand.name}
        </Link>
        <nav className="hidden items-center gap-4 text-sm md:flex">
          <Link href="/jadwal">Jadwal boat</Link>
          <Link href="/paket">Paket tour</Link>
          <Link href="/daftar/mitra">Jadi mitra</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {user ? (
            <>
              <Button variant="ghost" asChild><Link href="/akun">Akun</Link></Button>
              {(ctx?.memberships?.length ?? 0) > 0 || ctx?.platform_role ? (
                <Button variant="ghost" asChild><Link href="/operator">Operator</Link></Button>
              ) : null}
              {ctx?.platform_role ? (
                <Button variant="ghost" asChild><Link href="/admin">Admin</Link></Button>
              ) : null}
              <form action={signOut}>
                <Button variant="outline" type="submit">Keluar</Button>
              </form>
            </>
          ) : (
            <>
              <Button variant="ghost" asChild><Link href="/masuk">Masuk</Link></Button>
              <Button asChild><Link href="/daftar">Daftar</Link></Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
