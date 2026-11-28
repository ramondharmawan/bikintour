"use client"

import NextLink, { useLinkStatus } from "next/link"
import { LoaderCircle } from "lucide-react"
import { useEffect, useRef, type ComponentProps } from "react"
import { cn } from "@/lib/utils"

function LinkPendingMark() {
  const { pending } = useLinkStatus()
  const mark = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const anchor = mark.current?.closest("a")
    if (!anchor) return
    if (pending) {
      anchor.setAttribute("data-link-pending", "true")
      anchor.setAttribute("aria-busy", "true")
    } else {
      anchor.removeAttribute("data-link-pending")
      anchor.removeAttribute("aria-busy")
    }
    return () => {
      anchor.removeAttribute("data-link-pending")
      anchor.removeAttribute("aria-busy")
    }
  }, [pending])

  return (
    <span ref={mark} className={pending ? "inline-flex shrink-0" : "hidden"} aria-hidden>
      {pending ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
    </span>
  )
}

/** Link Next yang menandai klik dan proses navigasi yang benar-benar berjalan. */
export function PendingLink({ className, children, ...props }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink
      {...props}
      className={cn(
        "active:scale-[0.98] active:brightness-95 data-[link-pending=true]:cursor-wait data-[link-pending=true]:opacity-70",
        className,
      )}
    >
      {children}
      <LinkPendingMark />
    </NextLink>
  )
}
