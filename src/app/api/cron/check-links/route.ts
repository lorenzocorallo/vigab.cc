import { createHash, timingSafeEqual } from "node:crypto"
import { env } from "@/env"
import { analyticsService } from "@/lib/analytics-service"
import { checkLinks } from "@/lib/link-checker"
import { isPlaceholderSecret } from "@/lib/placeholder-secret"

export const dynamic = "force-dynamic"
export const maxDuration = 60

function isAuthorized(request: Request) {
  if (!env.CRON_SECRET || isPlaceholderSecret(env.CRON_SECRET)) return false
  const digest = (value: string) => createHash("sha256").update(value).digest()
  return timingSafeEqual(
    digest(request.headers.get("authorization") ?? ""),
    digest(`Bearer ${env.CRON_SECRET}`)
  )
}

/** Daily job (see `vercel.json`): broken links and expired visitor hashes. */
export async function GET(request: Request) {
  if (!isAuthorized(request))
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  await analyticsService.purgeExpiredDedup()
  return Response.json(await checkLinks())
}
