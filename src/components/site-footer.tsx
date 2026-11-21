import Link from "next/link"
import { brand, pricingModel } from "@/lib/brand"

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-border bg-sea text-primary-foreground">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-3">
        <div>
          <p className="font-display text-3xl">{brand.name}</p>
          <p className="mt-2 max-w-sm text-sm text-primary-foreground/80">{brand.tagline}. Berbasis di {brand.city}.</p>
        </div>
        <div className="text-sm">
          <p className="font-medium">Kontak</p>
          <p className="mt-2">{brand.supportEmail}</p>
          <p>{brand.supportPhone}</p>
          <p>{brand.hours}</p>
          <a className="underline" href={`https://wa.me/${brand.whatsapp}`}>WhatsApp</a>
        </div>
        <div className="text-sm text-primary-foreground/80">
          <p>{pricingModel.payout}</p>
          <div className="mt-3 flex gap-3">
            <Link href="/jadwal">Cari tiket</Link>
            <Link href="/daftar/mitra">Daftar operator</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
