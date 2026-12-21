import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import type { BioPagePutInput } from "@/lib/bio-contract"
import { selectVisibleBlocks } from "@/lib/bio-visibility"
import { BioPageView } from "../bio-page-view"
import type { Block } from "./model"

export function Preview({
  page,
  blocks,
}: {
  page: BioPagePutInput
  blocks: Block[]
}) {
  const [width, setWidth] = useState(390)
  const frame = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setScale(Math.min(1, entry.contentRect.width / width))
    )
    if (frame.current) observer.observe(frame.current)
    return () => observer.disconnect()
  }, [width])
  return (
    <section className="min-w-0 space-y-3 lg:sticky lg:top-4">
      <div className="flex items-center justify-center gap-2">
        {[390, 768, 1280].map((w) => (
          <Button
            key={w}
            variant={width === w ? "default" : "outline"}
            aria-pressed={width === w}
            onClick={() => setWidth(w)}
          >
            {w === 390 ? "Mobile" : w === 768 ? "Tablet" : "Desktop"}
          </Button>
        ))}
      </div>
      <div
        ref={frame}
        className="max-h-[75vh] overflow-x-hidden overflow-y-auto rounded-2xl border bg-muted p-2"
      >
        <div
          inert
          className="mx-auto origin-top-left"
          style={{ width, zoom: scale }}
        >
          <BioPageView
            page={page}
            blocks={selectVisibleBlocks(
              blocks.map((b) =>
                b.opaque ||
                (!b.id &&
                  !b.direct_url &&
                  !b.url_id &&
                  ["link", "social"].includes(b.block_type))
                  ? {
                      ...b,
                      title:
                        b.title || b.subtitle || b.icon_key || b.block_type,
                      direct_url: "https://example.invalid",
                    }
                  : b
              ),
              new Date()
            )}
          />
        </div>
      </div>
    </section>
  )
}
