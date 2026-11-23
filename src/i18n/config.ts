export const locales = ["id", "en", "ru"] as const
export type Locale = (typeof locales)[number]
export const defaultLocale: Locale = "id"
export const localeCookie = "bt_lang"

export const localeLabels: Record<Locale, string> = {
  id: "Indonesia",
  en: "English",
  ru: "Русский",
}

export function isLocale(value: string | undefined | null): value is Locale {
  return Boolean(value && locales.includes(value as Locale))
}
