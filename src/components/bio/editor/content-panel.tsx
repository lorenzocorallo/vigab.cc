import { useQuery } from "@tanstack/react-query"
import { ChevronRight, Plus, UserRound } from "lucide-react"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { type BioPagePutInput, bioContract } from "@/lib/bio-contract"
import { cn } from "@/lib/utils"
import { isAllowedImageUrl } from "@/lib/validations"
import type { Placement } from "./add-dialog"
import { request } from "./api"
import { BlockGlyph } from "./fields"
import { blockProblem } from "./model"
import { Order } from "./order"

/** Mirrors the page from top to bottom: you, your icons, then the cards. */
export function ContentPanel({
  page,
  blocks,
  add,
  editProfile,
  ...order
}: Omit<React.ComponentProps<typeof Order>, "counts"> & {
  page: BioPagePutInput
  add: (placement: Placement) => void
  editProfile: () => void
}) {
  const clicks = useQuery({
    queryKey: ["bio-block-clicks"],
    queryFn: async () =>
      bioContract.blockClicks.responses[200].parse(
        await request("bio/block-clicks")
      ),
  })
  const icons = blocks.filter((b) => b.block_type === "social")
  const cards = blocks.filter((b) => b.block_type !== "social")

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-card">
        <button
          type="button"
          className="flex w-full items-center gap-3 rounded-xl p-3 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={editProfile}
        >
          <span className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-muted">
            {page.avatar_url && isAllowedImageUrl(page.avatar_url) ? (
              <Image
                src={page.avatar_url}
                alt=""
                fill
                sizes="56px"
                className="object-cover"
              />
            ) : (
              <UserRound className="size-6 text-muted-foreground" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">
              {page.display_name || "Your name"}
            </span>
            <span className="block truncate text-sm text-muted-foreground">
              {page.bio || "Add a photo and a short bio"}
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </button>
        <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3">
          {icons.map((b) => (
            <button
              key={b.key}
              type="button"
              aria-label={`Edit ${b.title || "icon"}`}
              title={[
                b.title,
                b.id &&
                  clicks.data?.[b.id] !== undefined &&
                  `${clicks.data[b.id]} clicks in 30 days`,
              ]
                .filter(Boolean)
                .join(" · ")}
              className={cn(
                "grid size-9 place-items-center rounded-full bg-muted outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
                !b.is_active && "opacity-40",
                blockProblem(b) && "ring-1 ring-amber-300"
              )}
              onClick={() => order.edit(b)}
            >
              {b.icon_key ? (
                <BlockGlyph name={b.icon_key} />
              ) : (
                <span className="text-xs">{b.title.slice(0, 2) || "?"}</span>
              )}
            </button>
          ))}
          <Button
            type="button"
            variant="outline"
            size={icons.length ? "icon" : "sm"}
            className="rounded-full border-dashed"
            aria-label="Add an icon under your name"
            onClick={() => add("social")}
          >
            <Plus /> {!icons.length && "Social icons"}
          </Button>
        </div>
      </div>

      <Button
        type="button"
        size="lg"
        className="w-full rounded-full"
        onClick={() => add("link")}
      >
        <Plus /> Add
      </Button>

      {cards.length ? (
        <Order {...order} blocks={cards} counts={clicks.data} />
      ) : (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Your page has no cards yet. Press Add and paste your first link: the
          icon and the title are filled in for you.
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
