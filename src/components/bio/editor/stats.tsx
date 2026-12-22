import { useQuery } from "@tanstack/react-query"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { bioContract } from "@/lib/bio-contract"
import { request } from "./api"

/** Traffic of all public pages over the last 30 days. */
export function Stats() {
  const { data } = useQuery({
    queryKey: ["bio-stats"],
    queryFn: async () =>
      bioContract.stats.responses[200].parse(await request("bio/stats")),
  })
  if (!data) return null

  // Short link clicks are hidden from people who cannot read short links.
  const clicks = data.clicks === null ? null : data.clicks + data.direct_clicks
  const ctr =
    clicks !== null && data.views > 0
      ? `${Math.round((clicks / data.views) * 100)}%`
      : null

  const figures = [
    [data.views, "views"],
    [data.unique_views, "unique"],
    clicks !== null
      ? [clicks, "clicks"]
      : [data.direct_clicks, "clicks outside short links"],
    ...(ctr ? [[ctr, "CTR"]] : []),
  ]
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="flex h-9 items-center gap-4 text-xs whitespace-nowrap text-muted-foreground tabular-nums lg:max-xl:hidden">
          <span>
            <span className="sr-only">All pages, last </span>30 days
          </span>
          <dl className="flex items-center gap-4">
            {figures.map(([value, label]) => (
              <div key={label} className="flex flex-row-reverse gap-1">
                <dt>{label}</dt>
                <dd className="font-medium text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        All pages, last 30 days{ctr && ". CTR is clicks per view"}
      </TooltipContent>
    </Tooltip>
  )
}
