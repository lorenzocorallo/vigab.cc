"use client"

import { useEffect } from "react"

/** Counts clicks on the blocks of the public page, without identifying anyone. */
export function ClickTracker() {
  useEffect(() => {
    const count = (event: MouseEvent) => {
      // auxclick also fires for the right button, which opens nothing.
      if (event.button > 1 || !(event.target instanceof Element)) return
      const block = event.target.closest<HTMLElement>(
        "a[data-block-id], button[data-block-id]"
      )
      // The beacon survives the page being closed by the click itself.
      if (block) navigator.sendBeacon(`/bio-clicks/${block.dataset.blockId}`)
    }
    document.addEventListener("click", count)
    document.addEventListener("auxclick", count)
    return () => {
      document.removeEventListener("click", count)
      document.removeEventListener("auxclick", count)
    }
  }, [])
  return null
}
