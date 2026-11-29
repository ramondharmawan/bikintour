"use client"

import { ChevronDown, LoaderCircle } from "lucide-react"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import { localeLabels, locales, type Locale } from "@/i18n/config"

export function LanguageSwitcher({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const pathname = usePathname() || "/"
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const clear = () => setBusy(false)
    window.addEventListener("pageshow", clear)
    return () => window.removeEventListener("pageshow", clear)
  }, [])

  return (
    <label className={`relative inline-flex items-center ${compact ? "w-full" : ""}`}>
      <span className="sr-only">Language</span>
      <select
        value={locale}
        disabled={busy}
        aria-label="Language"
        onChange={(event) => {
          const next = event.target.value
          if (!locales.includes(next as Locale) || next === locale) return
          setBusy(true)
          window.location.assign(`/api/locale?lang=${next}&next=${encodeURIComponent(pathname)}`)
        }}
        className={`h-9 appearance-none rounded-md border bg-background py-1.5 pl-3 pr-8 text-xs font-medium ${
          compact ? "w-full" : ""
        } ${busy ? "cursor-wait opacity-70" : "cursor-pointer"}`}
      >
        {locales.map((item) => (
          <option key={item} value={item}>
            {localeLabels[item]}
          </option>
        ))}
      </select>
      {busy ? (
        <LoaderCircle className="pointer-events-none absolute right-2 size-3.5 animate-spin text-muted-foreground" aria-hidden />
      ) : (
        <ChevronDown className="pointer-events-none absolute right-2 size-3.5 text-muted-foreground" aria-hidden />
      )}
    </label>
  )
}
