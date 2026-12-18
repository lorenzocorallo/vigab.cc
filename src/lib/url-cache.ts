import { revalidateTag, unstable_cache } from "next/cache"
import { type ClickTarget, urlService } from "./url-service"

/** Global cache tag attached to every cached short-code resolution entry. */
export const URL_CACHE_TAG_ALL = "url-targets"

/** Safety-net TTL (seconds) in case the DB is edited outside the app. */
export const URL_CACHE_REVALIDATE_SECONDS = 3600

/** Granular cache tag for a single primary short_code or alias_code. */
export function urlCodeCacheTag(code: string): string {
  return `url-code:${code}`
}

/**
 * Cached hot-path lookup for `/<shortCode>` redirects.
 *
 * Uses Next.js Data Cache (`unstable_cache`) tagged with both the global tag
 * and a per-code tag so mutations invalidate only the affected short codes and
 * aliases without flushing unrelated links.
 */
export function resolveClickTargetCached(
  code: string
): Promise<ClickTarget | null> {
  return unstable_cache(
    async () => urlService.resolveClickTarget(code),
    ["url-resolve", code],
    {
      tags: [URL_CACHE_TAG_ALL, urlCodeCacheTag(code)],
      revalidate: URL_CACHE_REVALIDATE_SECONDS,
    }
  )()
}

/**
 * Invalidate cached redirect targets for one or more short codes / aliases.
 * Deduplicates codes and ignores nullish/empty entries.
 */
export function revalidateUrlCodes(
  codes: Iterable<string | null | undefined>
): void {
  const unique = new Set<string>()
  for (const code of codes) {
    if (code) unique.add(code)
  }
  for (const code of unique) {
    revalidateTag(urlCodeCacheTag(code))
  }
}

/** Invalidate all cached redirect targets at once. */
export function revalidateAllUrlTargets(): void {
  revalidateTag(URL_CACHE_TAG_ALL)
}
