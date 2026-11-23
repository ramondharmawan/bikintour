"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"
import { localeLabels, locales, type Locale } from "@/i18n/config"
import { setLocale } from "@/server/actions"

export function LanguageSwitcher({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  function choose(next: Locale) {
    if (next === locale || pending) return
    startTransition(async () => {
      await setLocale(next)
      router.refresh()
    })
  }

  return (
    <div
      role="group"
      aria-label="Language"
      className={`relative z-50 inline-flex items-center rounded-md border bg-background p-0.5 ${compact ? "w-full" : ""}`}
    >
      {locales.map((item) => {
        const active = item === locale
        return (
          <button
            key={item}
            type="button"
            disabled={pending}
            aria-pressed={active}
            aria-label={localeLabels[item]}
            onClick={() => choose(item)}
            className={`cursor-pointer rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
              compact ? "flex-1" : ""
            } ${
              active
                ? "bg-sea text-primary-foreground"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            {item.toUpperCase()}
          </button>
        )
      })}
    </div>
  )
}
