"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { LoaderCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { rupiah, whenWita } from "@/lib/format"

type ReturnOption = {
  id: string
  depart_at: string
  brand_name: string
  boat_name?: string
  adult_price_idr: number | null
  origin_city: string
  destination_city: string
}

export type BookingTripLabels = {
  purchaseType: string
  oneWay: string
  roundTrip: string
  adult: string
  child: string
  infant: string
  recalculate: string
  returnTicket: string
  noReturnAfter: string
  returnNote: string
  pickReturn: string
}

type Props = {
  departureId: string
  adults: number
  childCount: number
  infants: number
  initialJenis: "sj" | "pp"
  initialReturnId: string
  returns: ReturnOption[]
  labels: BookingTripLabels
}

export function BookingTripType({
  departureId,
  adults,
  childCount,
  infants,
  initialJenis,
  initialReturnId,
  returns,
  labels,
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [jenis, setJenis] = useState<"sj" | "pp">(initialJenis)
  const [pulang, setPulang] = useState(initialReturnId)

  useEffect(() => {
    if (!pending) setBusyKey(null)
  }, [pending])

  function refresh(nextJenis: "sj" | "pp", nextPulang: string) {
    const params = new URLSearchParams()
    params.set("dewasa", String(adults))
    params.set("anak", String(childCount))
    params.set("bayi", String(infants))
    params.set("jenis", nextJenis)
    if (nextJenis === "pp" && nextPulang) params.set("pulang", nextPulang)
    startTransition(() => {
      router.replace(`/jadwal/${departureId}?${params.toString()}`)
    })
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-2 text-sm font-medium">{labels.purchaseType}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-busy={busyKey === "sj" || undefined}
            disabled={pending}
            className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm active:scale-[0.98] disabled:opacity-70 ${jenis === "sj" ? "bg-sea text-primary-foreground" : "border"} ${busyKey === "sj" ? "cursor-wait" : ""}`}
            onClick={() => {
              setBusyKey("sj")
              setJenis("sj")
              setPulang("")
              refresh("sj", "")
            }}
          >
            {busyKey === "sj" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            {labels.oneWay}
          </button>
          <button
            type="button"
            aria-busy={busyKey === "pp" || undefined}
            disabled={pending}
            className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm active:scale-[0.98] disabled:opacity-70 ${jenis === "pp" ? "bg-sea text-primary-foreground" : "border"} ${busyKey === "pp" ? "cursor-wait" : ""}`}
            onClick={() => {
              setBusyKey("pp")
              setJenis("pp")
              const first = pulang || returns[0]?.id || ""
              setPulang(first)
              refresh("pp", first)
            }}
          >
            {busyKey === "pp" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            {labels.roundTrip}
          </button>
        </div>
      </div>

      <form
        className="grid grid-cols-3 gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          const nextAdults = String(form.get("dewasa") || adults)
          const nextChildren = String(form.get("anak") || childCount)
          const nextInfants = String(form.get("bayi") || infants)
          const params = new URLSearchParams({
            dewasa: nextAdults,
            anak: nextChildren,
            bayi: nextInfants,
            jenis,
          })
          if (jenis === "pp" && pulang) params.set("pulang", pulang)
          startTransition(() => {
            router.replace(`/jadwal/${departureId}?${params.toString()}`)
          })
        }}
      >
        <label className="text-xs">
          {labels.adult}
          <input className="mt-1 h-9 w-full rounded-md border px-2" type="number" min={1} name="dewasa" defaultValue={adults} />
        </label>
        <label className="text-xs">
          {labels.child}
          <input className="mt-1 h-9 w-full rounded-md border px-2" type="number" min={0} name="anak" defaultValue={childCount} />
        </label>
        <label className="text-xs">
          {labels.infant}
          <input className="mt-1 h-9 w-full rounded-md border px-2" type="number" min={0} name="bayi" defaultValue={infants} />
        </label>
        <Button type="submit" variant="outline" className="col-span-3" disabled={pending} aria-busy={pending || undefined}>
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
          {labels.recalculate}
        </Button>
      </form>

      {jenis === "pp" ? (
        <div>
          <Label htmlFor="pulang">{labels.returnTicket}</Label>
          {returns.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">{labels.noReturnAfter}</p>
          ) : (
            <select
              id="pulang"
              value={pulang}
              onChange={(event) => {
                const next = event.target.value
                setPulang(next)
                refresh("pp", next)
              }}
              className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-sm"
            >
              <option value="">{labels.pickReturn}</option>
              {returns.map((item) => (
                <option key={item.id} value={item.id}>
                  {whenWita(item.depart_at)} · {item.brand_name} · {rupiah(item.adult_price_idr)}
                </option>
              ))}
            </select>
          )}
          <p className="mt-2 text-xs text-muted-foreground">{labels.returnNote}</p>
        </div>
      ) : null}
    </div>
  )
}
