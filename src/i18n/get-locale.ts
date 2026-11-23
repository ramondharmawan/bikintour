import { cookies } from "next/headers"
import { defaultLocale, isLocale, localeCookie, type Locale } from "@/i18n/config"
import { getDictionary, type Dictionary } from "@/i18n/dictionaries"

export async function getLocale(): Promise<Locale> {
  const jar = await cookies()
  const value = jar.get(localeCookie)?.value
  return isLocale(value) ? value : defaultLocale
}

export async function getI18n(): Promise<{ locale: Locale; dict: Dictionary }> {
  const locale = await getLocale()
  return { locale, dict: getDictionary(locale) }
}
