import Link from "next/link"
import { Flash } from "@/components/flash"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { getI18n } from "@/i18n/get-locale"
import { getSession } from "@/lib/session"
import { createAiTour } from "@/server/ai-actions"

export const dynamic = "force-dynamic"

export default async function AiTourPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const query = await searchParams
  const { dict } = await getI18n()
  const p = dict.packages
  const { user, supabase } = await getSession()

  let cities: string[] = []
  let recent: Array<{ id: string; title: string; created_at: string }> = []
  if (supabase) {
    const { data: ports } = await supabase.from("ports").select("city").eq("is_active", true).order("city")
    cities = [...new Set((ports ?? []).map((port) => port.city))]
    if (user) {
      const { data } = await supabase
        .from("ai_tour_plans")
        .select("id, plan, model, created_at")
        .neq("model", "pending")
        .order("created_at", { ascending: false })
        .limit(5)
      recent = (data ?? []).map((row) => ({
        id: row.id,
        title: String((row.plan as { title?: string } | null)?.title || "{p.aiEyebrow}"),
        created_at: row.created_at,
      }))
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div>
        <p className="text-sm uppercase tracking-[0.16em] text-muted-foreground">{p.aiEyebrow}</p>
        <h1 className="mt-2 font-display text-4xl md:text-5xl">{p.aiTitle}</h1>
<p className="mt-3 max-w-2xl text-sm text-muted-foreground">{p.aiIntro}</p>
      </div>

      <Flash error={query.error} ok={query.ok} />

      {!user ? (
        <div className="rounded-2xl border bg-card p-4 text-sm">
          <p>{p.aiLogin}</p>
          <Button asChild className="mt-3">
            <Link href={`/masuk?next=${encodeURIComponent("/paket/ai")}`}>{dict.nav.signIn}</Link>
          </Button>
        </div>
      ) : (
        <form action={createAiTour} className="grid gap-3 rounded-2xl border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="origin">{dict.schedule.from}</Label>
              <select id="origin" name="origin" required className="mt-1 h-10 w-full rounded-md border bg-background px-2" defaultValue={cities[0] || ""}>
                <option value="" disabled>
                  {dict.schedule.allCities}
                </option>
                {cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="destination">{dict.schedule.to}</Label>
              <select
                id="destination"
                name="destination"
                required
                className="mt-1 h-10 w-full rounded-md border bg-background px-2"
                defaultValue={cities.find((city) => city !== cities[0]) || cities[0] || ""}
              >
                <option value="" disabled>
                  {dict.schedule.allCities}
                </option>
                {cities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="days">{p.days}</Label>
              <Input id="days" name="days" type="number" min={1} max={14} defaultValue={3} required className="mt-1" />
            </div>
            <div>
              <Label htmlFor="travelers">{p.travelers}</Label>
              <Input id="travelers" name="travelers" type="number" min={1} max={20} defaultValue={2} required className="mt-1" />
            </div>
            <div>
              <Label htmlFor="budget_idr">{p.budget}</Label>
              <Input id="budget_idr" name="budget_idr" type="number" min={0} step={50000} placeholder="2500000" className="mt-1" />
            </div>
          </div>
          <div>
            <Label htmlFor="interests">{p.interests}</Label>
            <Textarea
              id="interests"
              name="interests"
              className="mt-1"
              placeholder={p.interestsPlaceholder}
              rows={3}
              maxLength={120}
            />
          </div>
          <label className="flex items-start gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              name="openrouter_consent"
              value="on"
              required
              className="mt-1"
            />
            <span>{p.aiConsent}</span>
          </label>
          <Button type="submit" className="w-max bg-coral text-white hover:bg-coral/90">
            {p.createAi}
          </Button>
        </form>
      )}

      {recent.length > 0 ? (
        <section className="space-y-2">
          <h2 className="font-display text-2xl">{p.recent}</h2>
          <ul className="space-y-2">
            {recent.map((item) => (
              <li key={item.id}>
                <Link href={`/paket/ai/${item.id}`} className="text-sm underline">
                  {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
