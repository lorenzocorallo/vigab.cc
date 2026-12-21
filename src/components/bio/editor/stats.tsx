import { useQuery } from "@tanstack/react-query"
import { bioContract } from "@/lib/bio-contract"
import { request } from "./api"

/** Traffic of the public page over the last 30 days. */
export function Stats() {
  const { data } = useQuery({
    queryKey: ["bio-stats"],
    queryFn: async () =>
      bioContract.stats.responses[200].parse(await request("bio/stats")),
  })
  if (!data) return null

  const ctr =
    data.clicks !== null && data.views > 0
      ? `${Math.round((data.clicks / data.views) * 100)}%`
      : null

  return (
    <span
      className="text-xs text-muted-foreground tabular-nums max-md:hidden"
      title="Last 30 days. Clicks count short links only; CTR is clicks per view."
    >
      30 days: {data.views} views · {data.unique_views} unique
      {data.clicks !== null && ` · ${data.clicks} clicks`}
      {ctr && ` · ${ctr} CTR`}
    </span>
  )
}
