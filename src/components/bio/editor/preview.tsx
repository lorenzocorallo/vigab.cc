import { Monitor, Smartphone, Tablet } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { bioFontVariables } from "@/app/bio-fonts"
import { selectVisibleBlocks } from "@/lib/bio-visibility"
import { cn } from "@/lib/utils"
import { BioPageView } from "../bio-page-view"
import { blockNames } from "./block-panel"
import { type Block, type Doc, normalizeDestination } from "./model"

const devices = [
  { width: 390, label: "Phone", Icon: Smartphone },
  { width: 768, label: "Tablet", Icon: Tablet },
  { width: 1280, label: "Desktop", Icon: Monitor },
]

/** Fill in what is still missing, so a block shows up while it is written. */
function previewBlock(b: Block, position: number) {
  const direct_url = b.opaque ? null : normalizeDestination(b.direct_url ?? "")
  const needsTarget =
    !b.url_id && !direct_url && ["link", "social"].includes(b.block_type)
  return {
    ...b,
    id: position + 1,
    position,
    content: b.block_type === "copy" ? b.content || "…" : b.content,
    title:
      b.title ||
      (needsTarget || (b.block_type === "copy" && !b.content)
        ? b.subtitle || blockNames[b.block_type]
        : ""),
    direct_url: needsTarget ? "https://example.invalid" : direct_url,
  }
}

export function Preview({
  doc,
  selected,
  select,
}: {
  doc: Doc
  /** A block key, or "profile". */
  selected: string | null
  /** Null when the profile was clicked. */
  select: (key: string | null) => void
}) {
  const [width, setWidth] = useState(390)
  const [canvas, setCanvas] = useState({ width: 390, height: 700 })
  const canvasRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState<string | null>(null)

  useEffect(() => {
    if (!canvasRef.current) return
    const observer = new ResizeObserver(([{ contentRect }]) => {
      // Hidden tabs measure 0; keep the last real size.
      if (contentRect.width)
        setCanvas({ width: contentRect.width, height: contentRect.height })
    })
    observer.observe(canvasRef.current)
    return () => observer.disconnect()
  }, [])

  const index = doc.blocks.findIndex((block) => block.key === selected)
  const selectedId = index < 0 ? selected : String(index + 1)
  useEffect(() => {
    const frame = frameRef.current
    const target =
      selectedId && frame?.querySelector(`[data-block-id="${selectedId}"]`)
    if (!frame || !target) return
    const outer = frame.getBoundingClientRect()
    const inner = target.getBoundingClientRect()
    if (inner.top < outer.top || inner.bottom > outer.bottom)
      frame.scrollBy({
        top: inner.top - outer.top - outer.height / 3,
        behavior: "smooth",
      })
  }, [selectedId])

  // The page is inert, so events land on the frame; find the block by place.
  const blockAt = (x: number, y: number) =>
    // Profile links sit inside the profile, so the last match is the closest.
    [...(frameRef.current?.querySelectorAll("[data-block-id]") ?? [])]
      .findLast((node) => {
        const box = node.getBoundingClientRect()
        return (
          x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
        )
      })
      ?.getAttribute("data-block-id") ?? null

  const scale = Math.min(1, canvas.width / width)
  const blocks = selectVisibleBlocks(doc.blocks.map(previewBlock), new Date())
  const outline = (id: string, color: string) =>
    `[data-bio-preview] [data-block-id="${id}"]{outline:3px solid ${color};outline-offset:3px}`

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <fieldset className="mx-auto flex gap-1 rounded-lg bg-muted p-1">
        <legend className="sr-only">Preview size</legend>
        {devices.map(({ width: w, label, Icon }) => (
          <button
            key={w}
            type="button"
            aria-pressed={width === w}
            className="flex items-center gap-1.5 rounded-md px-3 py-1 text-xs text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:text-foreground"
            onClick={() => setWidth(w)}
          >
            <Icon className="size-3.5" /> {label}
          </button>
        ))}
      </fieldset>
      <div ref={canvasRef} className="min-h-0 flex-1">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: shortcut for the block list, which has the same buttons */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: shortcut for the block list, which has the same buttons */}
        <div
          ref={frameRef}
          data-bio-preview
          className={cn(
            "mx-auto h-full cursor-pointer overflow-x-hidden overflow-y-auto rounded-2xl ring-1 ring-border [scrollbar-width:thin]",
            width === 390 && "rounded-[2rem]"
          )}
          style={{ width: width * scale }}
          onPointerMove={(e) => setHovered(blockAt(e.clientX, e.clientY))}
          onPointerLeave={() => setHovered(null)}
          onClick={(e) => {
            const id = blockAt(e.clientX, e.clientY)
            const block = doc.blocks[Number(id) - 1]
            if (block) select(block.key)
            else if (id) select(null)
          }}
        >
          <style>
            {hovered && outline(hovered, "#7aa2ff80")}
            {selectedId && outline(selectedId, "#7aa2ff")}
          </style>
          <div
            inert
            className={cn("grid", bioFontVariables)}
            style={{ width, zoom: scale, minHeight: canvas.height / scale }}
          >
            <BioPageView page={doc.page} blocks={blocks} />
          </div>
        </div>
      </div>
    </div>
  )
}
