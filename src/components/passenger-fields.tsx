"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function PassengerFields({ initial = 1 }: { initial?: number }) {
  const [rows, setRows] = useState(() => Array.from({ length: initial }, () => ({ name: "", type: "adult" })))
  return (
    <div className="space-y-3">
      <input type="hidden" name="passenger_count" value={rows.length} />
      {rows.map((row, index) => (
        <div key={index} className="grid gap-2 md:grid-cols-[1fr_160px]">
          <div>
            <Label htmlFor={`passenger_name_${index}`}>Penumpang {index + 1}</Label>
            <Input id={`passenger_name_${index}`} name={`passenger_name_${index}`} required minLength={2} defaultValue={row.name} />
          </div>
          <div>
            <Label htmlFor={`passenger_type_${index}`}>Jenis</Label>
            <select id={`passenger_type_${index}`} name={`passenger_type_${index}`} defaultValue={row.type} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
              <option value="adult">Dewasa</option>
              <option value="child">Anak</option>
              <option value="infant">Bayi</option>
            </select>
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={() => setRows((current) => [...current, { name: "", type: "adult" }])}>
        Tambah penumpang
      </Button>
    </div>
  )
}
