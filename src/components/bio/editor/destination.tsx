import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ChartNoAxesColumn, Link2, Loader2, Unlink } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useDebounce } from "use-debounce"
import { AnalyticsDialog } from "@/components/analytics-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useUrls } from "@/hooks/urls"
import { URLRecord } from "@/lib/schemas"
import { displayUrl } from "@/lib/utils"
import { request } from "./api"
import { Field } from "./fields"
import { type Block, normalizeDestination } from "./model"

type Target = Pick<Block, "url_id" | "short_code" | "direct_url" | "opaque">
type Props = {
  block: Block
  readUrls: boolean
  writeUrls: boolean
  optional?: boolean
  onChange: (target: Partial<Target>, tag?: string) => void
}

function Picker({
  select,
}: {
  select: (url: { id: number; short_code: string }) => void
}) {
  const [search, setSearch] = useState("")
  const [debounced] = useDebounce(search, 250)
  const { urls, loading } = useUrls({
    search: debounced || undefined,
    page: 1,
    limit: 8,
  })
  return (
    <div className="space-y-2 rounded-lg border p-2">
      <Input
        type="search"
        aria-label="Search your short links"
        placeholder="Search your short links"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ul className="max-h-60 overflow-y-auto">
        {urls.map((url) => (
          <li key={url.id}>
            <button
              type="button"
              className="w-full min-w-0 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
              onClick={() => select(url)}
            >
              <span className="block font-medium">/{url.short_code}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {url.original_url}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!urls.length && (
        <p className="px-2 pb-1 text-xs text-muted-foreground">
          {loading ? "Loading…" : "No short links found."}
        </p>
      )}
    </div>
  )
}

/** Where a short link leads, its other addresses, and its statistics. */
function ShortLinkDetails({ code }: { code: string }) {
  const [open, setOpen] = useState(false)
  const { data } = useQuery({
    queryKey: ["urls", "one", code],
    queryFn: async () =>
      URLRecord.parse(await request(`urls/${encodeURIComponent(code)}`)),
    staleTime: 60_000,
    retry: false,
  })
  return (
    <div className="flex items-start gap-3 text-xs text-muted-foreground">
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="truncate" title={data?.original_url}>
          {data ? `Opens ${displayUrl(data.original_url)}` : "\u00a0"}
        </p>
        {!!data?.aliases.length && (
          <p>
            Its aliases ({data.aliases.map((alias) => `/${alias}`).join(", ")})
            lead there too.
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-mt-1"
        onClick={() => setOpen(true)}
      >
        <ChartNoAxesColumn /> Statistics
      </Button>
      <AnalyticsDialog
        open={open}
        shortCode={code}
        onClose={() => setOpen(false)}
      />
    </div>
  )
}

export function Destination({
  block,
  readUrls,
  writeUrls,
  optional,
  onChange,
}: Props) {
  const client = useQueryClient()
  const [picking, setPicking] = useState(!optional && !block.direct_url)
  const shorten = useMutation({
    mutationFn: async (url: string) =>
      URLRecord.parse(await request("urls", "POST", { url })),
    onSuccess: (url) => {
      onChange({
        url_id: url.id,
        short_code: url.short_code,
        direct_url: null,
        opaque: false,
      })
      void client.invalidateQueries({ queryKey: ["urls"] })
      void client.invalidateQueries({ queryKey: ["tags"] })
      toast.success(`Now going through /${url.short_code}`)
    },
    onError: (error) => toast.error(error.message),
  })

  if (block.opaque || block.url_id)
    return (
      <div className="space-y-1.5">
        <span className="text-sm text-muted-foreground">Destination</span>
        <div className="flex items-center h-9 gap-2 rounded-md border bg-input/10 pr-0.5 pl-3 text-sm">
          <Link2 className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">
            {block.opaque ? "Private short link" : `/${block.short_code}`}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange({
                url_id: null,
                short_code: null,
                direct_url: null,
                opaque: false,
              })
            }
          >
            <Unlink /> Change
          </Button>
        </div>
        {readUrls && block.short_code && (
          <ShortLinkDetails code={block.short_code} />
        )}
      </div>
    )

  const href = normalizeDestination(block.direct_url ?? "")
  const canShorten = writeUrls && !!href && /^https?:\/\//i.test(href)
  return (
    <div className="space-y-2">
      <Field label={optional ? "Link (optional)" : "Destination"}>
        {(id) => (
          <Input
            id={id}
            inputMode="url"
            autoComplete="off"
            placeholder="example.com, name@example.com, +39…"
            value={block.direct_url ?? ""}
            onChange={(e) =>
              onChange({ direct_url: e.target.value || null }, "direct_url")
            }
            onBlur={() => {
              if (href !== block.direct_url)
                onChange({ direct_url: href }, "direct_url")
            }}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        {canShorten && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={shorten.isPending}
            onClick={() => shorten.mutate(href)}
          >
            {shorten.isPending ? (
              <Loader2 className="animate-spin" />
            ) : (
              <ChartNoAxesColumn />
            )}
            Shorten for detailed stats
          </Button>
        )}
        {readUrls && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={picking}
            onClick={() => setPicking(!picking)}
          >
            <Link2 /> Use a short link
          </Button>
        )}
      </div>
      {picking && (
        <Picker
          select={(url) => {
            setPicking(false)
            onChange({
              url_id: url.id,
              short_code: url.short_code,
              direct_url: null,
              opaque: false,
            })
          }}
        />
      )}
    </div>
  )
}
