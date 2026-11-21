"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"

type Props = {
  cities: string[]
  defaults: {
    jenis?: string
    asal?: string
    tujuan?: string
    tanggal?: string
    tanggal_pulang?: string
  }
}

export function ScheduleSearchForm({ cities, defaults }: Props) {
  const [jenis, setJenis] = useState(defaults.jenis === "pp" ? "pp" : "sj")
  const [asal, setAsal] = useState(defaults.asal ?? "")
  const [tujuan, setTujuan] = useState(defaults.tujuan ?? "")
  const [tanggal, setTanggal] = useState(defaults.tanggal ?? "")
  const [tanggalPulang, setTanggalPulang] = useState(defaults.tanggal_pulang ?? "")

  const minReturn = useMemo(() => tanggal || undefined, [tanggal])

  function swapCities() {
    setAsal(tujuan)
    setTujuan(asal)
  }

  return (
    <form method="get" action="/jadwal" className="relative z-10 space-y-5 rounded-2xl border bg-card p-4 shadow-sm md:p-5">
      <fieldset className="relative z-20 space-y-2 border-b border-border/70 pb-4">
        <legend className="px-0 text-sm font-medium">Jenis pembelian</legend>
        <div className="mt-2 grid max-w-md grid-cols-2 gap-2">
          <label className="relative block cursor-pointer">
            <input
              type="radio"
              name="jenis"
              value="sj"
              checked={jenis === "sj"}
              onChange={() => setJenis("sj")}
              className="peer sr-only"
            />
            <span className="flex h-11 items-center justify-center rounded-md border text-sm peer-checked:border-sea peer-checked:bg-sea peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
              Sekali jalan
            </span>
          </label>
          <label className="relative block cursor-pointer">
            <input
              type="radio"
              name="jenis"
              value="pp"
              checked={jenis === "pp"}
              onChange={() => setJenis("pp")}
              className="peer sr-only"
            />
            <span className="flex h-11 items-center justify-center rounded-md border text-sm peer-checked:border-sea peer-checked:bg-sea peer-checked:text-primary-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
              Pulang-pergi
            </span>
          </label>
        </div>
      </fieldset>

      <div className="relative z-10 grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="asal" className="text-sm font-medium">
            Dari
          </label>
          <select
            id="asal"
            name="asal"
            value={asal}
            onChange={(event) => setAsal(event.target.value)}
            required={jenis === "pp"}
            className="h-11 w-full rounded-md border bg-background px-3"
          >
            <option value="">{jenis === "pp" ? "Pilih kota asal" : "Semua kota"}</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="tujuan" className="text-sm font-medium">
              Ke
            </label>
            <button
              type="button"
              onClick={swapCities}
              className="rounded-md border px-2 py-1 text-xs hover:bg-secondary"
              aria-label="Tukar kota"
            >
              Tukar
            </button>
          </div>
          <select
            id="tujuan"
            name="tujuan"
            value={tujuan}
            onChange={(event) => setTujuan(event.target.value)}
            required={jenis === "pp"}
            className="h-11 w-full rounded-md border bg-background px-3"
          >
            <option value="">{jenis === "pp" ? "Pilih kota tujuan" : "Semua kota"}</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={`relative z-10 grid gap-4 ${jenis === "pp" ? "sm:grid-cols-2" : "max-w-sm"}`}>
        <div className="space-y-1.5">
          <label htmlFor="tanggal" className="text-sm font-medium">
            Tanggal pergi
          </label>
          <input
            id="tanggal"
            type="date"
            name="tanggal"
            value={tanggal}
            onChange={(event) => {
              const next = event.target.value
              setTanggal(next)
              if (tanggalPulang && next && tanggalPulang < next) setTanggalPulang(next)
            }}
            className="h-11 w-full rounded-md border bg-background px-3"
          />
        </div>
        {jenis === "pp" ? (
          <div className="space-y-1.5">
            <label htmlFor="tanggal_pulang" className="text-sm font-medium">
              Tanggal pulang (opsional)
            </label>
            <input
              id="tanggal_pulang"
              type="date"
              name="tanggal_pulang"
              min={minReturn}
              value={tanggalPulang}
              onChange={(event) => setTanggalPulang(event.target.value)}
              className="h-11 w-full rounded-md border bg-background px-3"
            />
          </div>
        ) : null}
      </div>

      <div className="relative z-10 flex flex-wrap items-center gap-3 pt-1">
        <Button type="submit" className="h-11 min-w-32 bg-coral text-white hover:bg-coral/90">
          Cari jadwal
        </Button>
        <p className="text-sm text-muted-foreground">
          {jenis === "pp"
            ? "Pilih tiket pergi dulu, lalu pilih tiket pulang. Boleh beda operator."
            : "Pesan satu arah; pulang bisa ditambah di halaman berikutnya."}
        </p>
      </div>
    </form>
  )
}
