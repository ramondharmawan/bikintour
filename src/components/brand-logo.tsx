import Image from "next/image"

/** Logo mark and live text stay legible at both desktop and mobile sizes. */
export function BrandLogo({ inverse = false }: { inverse?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
      <Image src="/brand/bikintour-mark.svg" width={40} height={40} alt="" aria-hidden="true" className="shrink-0" />
      <span className={`font-display text-[1.55rem] leading-none tracking-tight ${inverse ? "text-primary-foreground" : "text-sea"}`}>
        Bikin<span className={inverse ? "text-[#ffd5a7]" : "text-coral"}>Tour</span>
      </span>
    </span>
  )
}
