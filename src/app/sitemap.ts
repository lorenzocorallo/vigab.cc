import type { MetadataRoute } from "next"
import { env } from "@/env"
import { getBioPageCached, getBioPagesCached } from "@/lib/bio-cache"
import { bioPath } from "@/lib/bio-seo"

export const dynamic = "force-dynamic"

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = await getBioPagesCached()
  return Promise.all(
    pages.map(async ({ slug, updated_at }) => {
      const url = `https://${env.NEXT_PUBLIC_DOMAIN}${bioPath(slug)}`
      const page = (await getBioPageCached(slug))?.page
      return {
        url,
        lastModified: updated_at,
        ...(page?.translation && {
          alternates: {
            languages: {
              [page.lang]: `${url}?lang=${page.lang}`,
              [page.translation.lang]: `${url}?lang=${page.translation.lang}`,
            },
          },
        }),
      }
    })
  )
}
