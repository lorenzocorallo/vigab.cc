import { useQuery } from "@tanstack/react-query"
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

  return (
    <span
      className="text-xs text-muted-foreground tabular-nums max-md:hidden"
      title="All pages, last 30 days. CTR is clicks per view."
    >
      30 days: {data.views} views · {data.unique_views} unique
      {clicks !== null
        ? ` · ${clicks} clicks`
        : ` · ${data.direct_clicks} clicks outside short links`}
      {ctr && ` · ${ctr} CTR`}
    </span>
  )
}
