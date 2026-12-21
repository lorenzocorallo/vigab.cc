import type { Metadata } from "next"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { after } from "next/server"
import { bioFontVariables } from "@/app/bio-fonts"
import { BioPageView } from "@/components/bio/bio-page-view"
import { ClickTracker } from "@/components/bio/click-tracker"
import { env } from "@/env"
import { analyticsService } from "@/lib/analytics-service"
import { getRootBioPageCached } from "@/lib/bio-cache"
import { selectVisibleBlocks } from "@/lib/bio-visibility"
import { extractIp, isVisit } from "@/lib/request-ip"

export const dynamic = "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const data = await getRootBioPageCached()
  if (!data) return {}

  const title = data.page.display_name
  const description = data.page.bio || null
  return {
    metadataBase: new URL(`https://${env.NEXT_PUBLIC_DOMAIN}`),
    title,
    description,
    openGraph: { type: "profile", title, description: description ?? "" },
    twitter: { card: "summary_large_image" },
  }
}

export default async function HomePage() {
  const data = await getRootBioPageCached()
  if (!data) notFound()

  const h = await headers()
  if (isVisit(h)) {
    const view = {
      pageId: data.page.id,
      ip: extractIp(h),
      userAgent: h.get("user-agent") ?? "",
    }
    after(() => analyticsService.recordBioViewSafely(view))
  }

  const blocks = selectVisibleBlocks(data.blocks, new Date())
  return (
    <div className={`grid min-h-svh ${bioFontVariables}`}>
      <BioPageView page={data.page} blocks={blocks} />
      <ClickTracker />
    </div>
  )
}
