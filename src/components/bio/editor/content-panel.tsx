import { useQuery } from "@tanstack/react-query"
import { Copy, Heading, ImageIcon, Link2, Plus, Type } from "lucide-react"
import { useState } from "react"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { isSafeHref } from "@/lib/validations"
import { request } from "./api"
import {
  type Block,
  describeLink,
  linkedIds,
  newBlock,
  normalizeDestination,
} from "./model"
import { Order } from "./order"

const otherBlocks = [
  ["section", "Heading", Heading],
  ["text", "Text", Type],
  ["image", "Image", ImageIcon],
  ["copy", "Copy text", Copy],
] as const

export function ContentPanel({
  blocks,
  readUrls,
  disabled,
  add,
  ...order
}: Omit<React.ComponentProps<typeof Order>, "counts"> & {
  readUrls: boolean
  /** `open` goes straight to the new block's own fields. */
  add: (block: Block, open: boolean) => void
}) {
  const [link, setLink] = useState("")
  const [error, setError] = useState("")
  const ids = linkedIds(blocks)
  const clicks = useQuery({
    queryKey: ["bio-clicks", ids],
    enabled: readUrls && ids.length > 0,
    queryFn: async () =>
      z
        .record(z.string(), z.number())
        .parse(await request("bio/clicks", "POST", { ids })),
  })

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const href = normalizeDestination(link)
            if (!href) return
            if (!isSafeHref(href)) {
              setError("Use a web, email or phone link.")
              return
            }
            add(newBlock({ direct_url: href, ...describeLink(href) }), false)
            setLink("")
            setError("")
          }}
        >
          <Input
            aria-label="Paste a link, an email or a phone number"
            aria-invalid={!!error}
            placeholder="Paste a link, email or phone"
            autoComplete="off"
            value={link}
            onChange={(e) => {
              setLink(e.target.value)
              setError("")
            }}
          />
          <Button type="submit" disabled={!link.trim()}>
            <Plus /> Add
          </Button>
        </form>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          {readUrls && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => add(newBlock({}), true)}
            >
              <Link2 /> Short link
            </Button>
          )}
          {otherBlocks.map(([block_type, label, Icon]) => (
            <Button
              key={block_type}
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                add(
                  newBlock({
                    block_type,
                    title: block_type === "section" ? "New section" : "",
                    bento_size: block_type === "image" ? "2x2" : "2x1",
                  }),
                  true
                )
              }
            >
              <Icon /> {label}
            </Button>
          ))}
        </div>
      </div>

      {blocks.length ? (
        <Order
          {...order}
          blocks={blocks}
          disabled={disabled}
          counts={clicks.data}
        />
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Paste your first link above. The icon and title are filled in for you.
        </p>
      )}
      {clicks.error && (
        <p className="text-xs text-muted-foreground">
          Click counts are not available: {clicks.error.message}
        </p>
      )}
    </div>
  )
}
