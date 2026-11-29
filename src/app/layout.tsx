import type { Metadata } from "next"
import { Fraunces, Manrope } from "next/font/google"
import { headers } from "next/headers"
import { SiteFooter } from "@/components/site-footer"
import { SiteHeader } from "@/components/site-header"
import { getLocale } from "@/i18n/get-locale"
import { brand } from "@/lib/brand"
import "./globals.css"

const sans = Manrope({ subsets: ["latin", "cyrillic"], variable: "--font-figtree" })
const display = Fraunces({ subsets: ["latin"], variable: "--font-fraunces" })

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s · ${brand.name}` },
  description: brand.description,
  icons: { icon: [{ url: "/brand/favicon.svg", type: "image/svg+xml" }, { url: "/favicon.ico", sizes: "any" }], apple: "/brand/apple-touch-icon.png" },
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale()
  const nonce = (await headers()).get("x-nonce") ?? undefined
  return (
    <html lang={locale} className="h-full" nonce={nonce}>
      <body
        className={`${sans.variable} ${display.variable} flex min-h-dvh flex-col bg-background text-foreground antialiased`}
        data-nonce={nonce || undefined}
      >
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </body>
    </html>
  )
}
