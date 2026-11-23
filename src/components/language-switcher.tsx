"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { localeLabels, locales, type Locale } from "@/i18n/config"
import { setLocale } from "@/server/actions"

export function LanguageSwitcher({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <label className={`inline-flex items-center gap-2 text-sm ${compact ? "" : ""}`}>
      {!compact ? <span className="sr-only">Language</span> : null}
      <select
        aria-label="Language"
        className="h-9 rounded-md border bg-background px-2 text-sm"
        value={locale}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value as Locale
          startTransition(async () => {
            await setLocale(next)
            router.refresh()
          })
        }}
      >
        {locales.map((item) => (
          <option key={item} value={item}>
            {localeLabels[item]}
          </option>
        ))}
      </select>
    </label>
  )
}
