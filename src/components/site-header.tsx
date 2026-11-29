import { PendingLink as Link } from "@/components/pending-link"
import { LanguageSwitcher } from "@/components/language-switcher"
import { Button } from "@/components/ui/button"
import { getI18n } from "@/i18n/get-locale"
import { brand } from "@/lib/brand"
import { getSession } from "@/lib/session"
import { signOut } from "@/server/auth-actions"
import { CsrfField } from "@/components/csrf-field"

export async function SiteHeader() {
  const { locale, dict } = await getI18n()
  const { user, ctx } = await getSession()
  const publicLinks = [
    { href: "/jadwal", label: dict.nav.schedule },
    { href: "/paket", label: dict.nav.packages },
    { href: "/paket/ai", label: dict.nav.aiPackages },
    { href: "/blog", label: "Blog" },
    { href: "/galeri", label: locale === "id" ? "Galeri" : locale === "ru" ? "Галерея" : "Gallery" },
    { href: "/shop", label: locale === "ru" ? "Магазин" : "Shop" },
  ]
  const accountLinks = [
    ...(user ? [{ href: "/akun", label: dict.nav.account }] : []),
    ...((ctx?.memberships?.length ?? 0) > 0 || ctx?.platform_role ? [{ href: "/operator", label: dict.nav.operator }] : []),
    ...(ctx?.platform_role ? [{ href: "/admin", label: dict.nav.admin }] : []),
  ]
  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/" className="font-display text-2xl leading-none tracking-tight text-sea">
          {brand.name}
        </Link>
        <nav className="hidden items-center gap-4 text-sm md:flex">
          {publicLinks.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <LanguageSwitcher locale={locale} />
          <div className="hidden items-center gap-2 md:flex">
            <AccountActions
              user={Boolean(user)}
              links={accountLinks}
              signInLabel={dict.nav.signIn}
              signUpLabel={dict.nav.signUp}
              signOutLabel={dict.nav.signOut}
            />
          </div>
          <details className="relative md:hidden">
            <summary className="cursor-pointer list-none rounded-md border px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
              {dict.nav.menu}
            </summary>
            <nav className="absolute right-0 z-40 mt-2 flex w-56 flex-col gap-1 rounded-xl border bg-background p-2 shadow-lg">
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
        <CsrfField />
                  <Button type="submit" variant="ghost" className="w-full justify-start rounded-lg px-2 py-2 text-left text-sm">
                    {dict.nav.signOut}
                  </Button>
                </form>
              ) : (
                <Link href="/masuk" className="rounded-lg px-2 py-2 text-sm hover:bg-secondary">
                  {dict.nav.signIn}
                </Link>
              )}
            </nav>
          </details>
        </div>
      </div>
    </header>
  )
}

function AccountActions({
  user,
  links,
  signInLabel,
  signUpLabel,
  signOutLabel,
}: {
  user: boolean
  links: { href: string; label: string }[]
  signInLabel: string
  signUpLabel: string
  signOutLabel: string
}) {
  return (
    <>
      {links.map((link) => (
        <Button key={link.href} variant="ghost" asChild>
          <Link href={link.href}>{link.label}</Link>
        </Button>
      ))}
      {user ? (
        <form action={signOut}>
        <CsrfField />
          <Button variant="outline" type="submit">
            {signOutLabel}
          </Button>
        </form>
      ) : (
        <>
          <Button variant="ghost" asChild>
            <Link href="/masuk">{signInLabel}</Link>
          </Button>
          <Button asChild>
            <Link href="/daftar">{signUpLabel}</Link>
          </Button>
        </>
      )}
    </>
  )
}
