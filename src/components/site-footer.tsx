import { PendingLink as Link } from "@/components/pending-link"
import { t } from "@/i18n/dictionaries"
import { getI18n } from "@/i18n/get-locale"
import { brand } from "@/lib/brand"
import { BrandLogo } from "@/components/brand-logo"

export async function SiteFooter() {
  const { dict } = await getI18n()
  return (
    <footer className="mt-16 border-t border-border bg-sea text-primary-foreground pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-3">
        <div>
          <Link href="/" aria-label="BikinTour — beranda"><BrandLogo inverse /></Link>
          <p className="mt-2 max-w-sm text-sm text-primary-foreground/80">
            {dict.footer.tagline}. {t(dict.footer.basedIn, { city: brand.city })}
          </p>
        </div>
        <div className="text-sm">
          <p className="font-medium">{dict.footer.contact}</p>
          <p className="mt-2">{brand.supportEmail}</p>
          <p>{brand.supportPhone}</p>
          <p>{brand.hours}</p>
          <a className="underline active:opacity-70" href={`https://wa.me/${brand.whatsapp}`}>
            WhatsApp
          </a>
        </div>
        <div className="text-sm text-primary-foreground/80">
          <p>{dict.footer.payout}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link href="/jadwal">{dict.footer.findTickets}</Link>
            <Link href="/daftar/mitra">{dict.nav.partner}</Link>
            <Link href="/daftar/mitra">{dict.footer.registerOperator}</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
