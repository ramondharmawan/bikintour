"use client"

import { usePathname } from "next/navigation"
import { localeLabels, locales, type Locale } from "@/i18n/config"

export function LanguageSwitcher({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const pathname = usePathname() || "/"

  return (
    <div
      role="group"
      aria-label="Language"
      className={`relative z-50 inline-flex items-center rounded-md border bg-background p-0.5 ${compact ? "w-full" : ""}`}
    >
      {locales.map((item) => {
        const active = item === locale
        const href = `/api/locale?lang=${item}&next=${encodeURIComponent(pathname)}`
        return (
          <a
            key={item}
            href={href}
            aria-current={active ? "true" : undefined}
            aria-label={localeLabels[item]}
            className={`cursor-pointer rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors ${
              compact ? "flex-1 text-center" : ""
            } ${
              active
                ? "bg-sea text-primary-foreground"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            {item.toUpperCase()}
          </a>
        )
      })}
    </div>
  )
}
