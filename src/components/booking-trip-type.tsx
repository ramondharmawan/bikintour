"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { whenWita, rupiah } from "@/lib/format"

type ReturnOption = {
  id: string
  depart_at: string
  brand_name: string
  boat_name?: string
  adult_price_idr: number | null
  origin_city: string
  destination_city: string
}

type Props = {
  departureId: string
  adults: number
  childCount: number
  infants: number
  initialJenis: "sj" | "pp"
  initialReturnId: string
  returns: ReturnOption[]
}

export function BookingTripType({
  departureId,
  adults,
  childCount,
  infants,
  initialJenis,
  initialReturnId,
  returns,
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [jenis, setJenis] = useState<"sj" | "pp">(initialJenis)
  const [pulang, setPulang] = useState(initialReturnId)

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
        <p className="mb-2 text-sm font-medium">Jenis pembelian</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`rounded-md px-3 py-2 text-sm ${jenis === "sj" ? "bg-sea text-primary-foreground" : "border"}`}
            onClick={() => {
              setJenis("sj")
              setPulang("")
              refresh("sj", "")
            }}
          >
            Sekali jalan
          </button>
          <button
            type="button"
            className={`rounded-md px-3 py-2 text-sm ${jenis === "pp" ? "bg-sea text-primary-foreground" : "border"}`}
            onClick={() => {
              setJenis("pp")
              const first = pulang || returns[0]?.id || ""
              setPulang(first)
              refresh("pp", first)
            }}
          >
            Pulang-pergi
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
          Dewasa
          <input className="mt-1 h-9 w-full rounded-md border px-2" type="number" min={1} name="dewasa" defaultValue={adults} />
        </label>
        <label className="text-xs">
          Anak
          <input className="mt-1 h-9 w-full rounded-md border px-2" type="number" min={0} name="anak" defaultValue={childCount} />
        </label>
        <label className="text-xs">
          Bayi
          <input className="mt-1 h-9 w-full rounded-md border px-2" type="number" min={0} name="bayi" defaultValue={infants} />
        </label>
        <Button type="submit" variant="outline" className="col-span-3" disabled={pending}>
          Hitung ulang
        </Button>
      </form>

      {jenis === "pp" ? (
        <div>
          <Label htmlFor="pulang">Tiket pulang</Label>
          {returns.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Belum ada jadwal balik setelah keberangkatan ini.</p>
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
              <option value="">Pilih jadwal pulang</option>
              {returns.map((item) => (
                <option key={item.id} value={item.id}>
                  {whenWita(item.depart_at)} · {item.brand_name} · {rupiah(item.adult_price_idr)}
                </option>
              ))}
            </select>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Operator pulang boleh berbeda. Satu pesanan mengunci kedua leg.</p>
        </div>
      ) : null}
    </div>
  )
}
