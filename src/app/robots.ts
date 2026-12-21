import type { MetadataRoute } from "next"
import { env } from "@/env"

export const dynamic = "force-dynamic"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/api/", "/auth/", "/session"],
    },
    sitemap: `https://${env.NEXT_PUBLIC_DOMAIN}/sitemap.xml`,
  }
}
