"use client"

import { type ComponentProps, useState } from "react"
import type { BioEmbed } from "@/lib/bio-embeds"
import styles from "./bio-page-view.module.css"

/**
 * A player or calendar of another site. Nothing is loaded from there until the
 * visitor presses the card, so opening the page tells that site nothing.
 */
export function EmbedCard({
  embed,
  href,
  title,
  italian,
  children,
  ...props
}: Omit<ComponentProps<"button">, "type" | "onClick"> & {
  embed: BioEmbed
  href: string
  title: string
  italian: boolean
}) {
  const [open, setOpen] = useState(false)
  if (!open)
    return (
      <button {...props} type="button" onClick={() => setOpen(true)}>
        {children}
      </button>
    )

  return (
    <div className={styles.embed}>
      <iframe
        className={styles.embedFrame}
        data-shape={embed.shape}
        src={embed.src}
        title={title}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write"
        referrerPolicy="strict-origin-when-cross-origin"
        // The button that had the focus is gone.
        ref={(frame) => frame?.focus({ preventScroll: true })}
      />
      <a href={href} target="_blank" rel="noopener">
        {italian ? `Apri su ${embed.provider}` : `Open on ${embed.provider}`}
      </a>
    </div>
  )
}
