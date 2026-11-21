import { NextResponse } from "next/server"
import { requireOperator } from "@/lib/session"

function csvCell(value: string | null | undefined) {
  const raw = String(value ?? "")
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw
  return `"${safe.replace(/"/g, '""')}"`
}

export async function GET(_request: Request, context: { params: Promise<{ departureId: string }> }) {
  const { departureId } = await context.params
  const { supabase, operatorId } = await requireOperator()
  const { data: departure } = await supabase.from("departures").select("id, operator_id, depart_at").eq("id", departureId).maybeSingle()
  if (!departure || departure.operator_id !== operatorId) {
    return new NextResponse("Manifest tidak tersedia untuk operator ini.", { status: 403 })
  }
  const { data: items } = await supabase
    .from("booking_items")
    .select("passenger_name, passenger_type, ticket_code, ticket_status")
    .eq("departure_id", departureId)
    .eq("operator_id", operatorId)
  const lines = [
    "nama,jenis,kode,status",
    ...(items ?? []).map((item) =>
      [csvCell(item.passenger_name), csvCell(item.passenger_type), csvCell(item.ticket_code), csvCell(item.ticket_status)].join(","),
    ),
  ]
  return new NextResponse(lines.join("\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="manifest-${departureId}.csv"`,
    },
  })
}
