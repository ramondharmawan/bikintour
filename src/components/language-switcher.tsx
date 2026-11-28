"use client"

import { LoaderCircle } from "lucide-react"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import { localeLabels, locales, type Locale } from "@/i18n/config"

export function LanguageSwitcher({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const pathname = usePathname() || "/"
  const [busy, setBusy] = useState<Locale | null>(null)

  useEffect(() => {
    const clear = () => setBusy(null)
    window.addEventListener("pageshow", clear)
    return () => window.removeEventListener("pageshow", clear)
  }, [])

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
            aria-busy={busy === item || undefined}
            aria-label={localeLabels[item]}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
              setBusy(item)
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors active:scale-[0.98] ${
              compact ? "flex-1 text-center" : ""
            } ${busy === item ? "cursor-wait opacity-70" : ""} ${
              active
                ? "bg-sea text-primary-foreground"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            {busy === item ? <LoaderCircle className="size-3 animate-spin" aria-hidden /> : null}
            {item.toUpperCase()}
          </a>
        )
      })}
    </div>
  )
}
