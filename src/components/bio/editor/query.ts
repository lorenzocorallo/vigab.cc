import { queryOptions } from "@tanstack/react-query"
import { BioPageWithBlocksResponse } from "@/lib/bio-contract"
import { request } from "./api"

/** Query string that picks a page; `null` is the main one. */
export const on = (slug: string | null) =>
  slug ? `?page=${encodeURIComponent(slug)}` : ""

export const loadBio = async (slug: string | null) =>
  BioPageWithBlocksResponse.nullable().parse(
    await request(`bio/page${on(slug)}`)
  )

/**
 * Shared with the dashboard, which prefetches it before the Bio tab opens. It
 * must not import the editor, whose code loads only with that tab.
 */
export const bioQuery = (readUrls: boolean, slug: string | null = null) =>
  queryOptions({
    queryKey: ["bio", readUrls, slug],
    queryFn: () => loadBio(slug),
    // Keep the data for the whole session and revalidate in the background on
    // open, so switching tabs never falls back to the loading state.
    gcTime: Number.POSITIVE_INFINITY,
    staleTime: 0,
  })
