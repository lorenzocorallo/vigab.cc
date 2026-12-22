import { after } from "next/server"
import { env } from "@/env"
import { analyticsService, PRIMARY_SCOPE } from "@/lib/analytics-service"
import { getBioPagesCached } from "@/lib/bio-cache"
import { bioPath } from "@/lib/bio-seo"
import { deviceFromUserAgent } from "@/lib/click-dimensions"
import { getCountryFromHeaders } from "@/lib/geo"
import { type LinkAccess, windowState } from "@/lib/link-access"
import {
  limitedClicksPage,
  passwordPage,
  previewPage,
  socialPage,
} from "@/lib/link-pages"
import { clickSource, forwardQuery, pickDestination } from "@/lib/redirect-url"
import { extractIp, isPreviewCrawler, isVisit } from "@/lib/request-ip"
import { resolveClickTargetCached, revalidateUrlCodes } from "@/lib/url-cache"
import { type ClickTarget, urlService } from "@/lib/url-service"
import { isLookupableShortCode, isSafeHttpUrl } from "@/lib/validations"

interface Props {
  params: Promise<{
    shortCode: string
  }>
}

const noStore = { "Cache-Control": "private, no-store" }

// After a POST only 303 makes the browser open the destination with a GET.
function redirectTo(request: Request, location: string) {
  return new Response(null, {
    status: request.method === "POST" ? 303 : 307,
    headers: { ...noStore, Location: location },
  })
}

function shortUrlNotFound(request: Request) {
  if (request.method === "HEAD") {
    return new Response(null, { status: 404, headers: noStore })
  }
  return redirectTo(request, "/404")
}

/** `/cv` leads to the bio page at `/p/cv`; short links come first. */
async function openBioPage(request: Request, code: string) {
  const pages = isLookupableShortCode(code) ? await getBioPagesCached() : []
  if (!pages.some(({ slug }) => slug === code)) return shortUrlNotFound(request)
  return redirectTo(request, bioPath(code) + new URL(request.url).search)
}

/** The link exists but is scheduled, expired or out of clicks. */
function unavailable(request: Request, { fallbackUrl }: LinkAccess) {
  return fallbackUrl && isSafeHttpUrl(fallbackUrl)
    ? redirectTo(request, new URL(fallbackUrl).href)
    : shortUrlNotFound(request)
}

async function findTarget(shortCode: string) {
  // Reject impossible codes (e.g. scanner probes like /wp-login.php or /robots.txt)
  // before hitting the cache or waking up Postgres.
  if (!isLookupableShortCode(shortCode)) return null
  const target = await resolveClickTargetCached(shortCode)
  return target && isSafeHttpUrl(target.originalUrl) ? target : null
}

function isOnline({ activeFrom, expiresAt }: LinkAccess) {
  return windowState(activeFrom, expiresAt, new Date()) === "online"
}

/** Where this visitor goes, with the query string of the short URL. */
function destinationFor(request: Request, target: ClickTarget) {
  const url = pickDestination(target, {
    country: getCountryFromHeaders(request.headers),
    device: deviceFromUserAgent(request.headers.get("user-agent") ?? ""),
  })
  return forwardQuery(url, new URL(request.url).searchParams)
}

/** Redirect to the destination and count the click after the response. */
function openLink(request: Request, shortCode: string, target: ClickTarget) {
  const { searchParams } = new URL(request.url)
  const response = redirectTo(request, destinationFor(request, target))
  if (request.method === "HEAD") return response

  // Read request metadata transiently. The IP and User-Agent live only inside
  // this request scope: they are handed to the analytics recorder to derive a
  // daily hash, then discarded. They are never persisted or logged.
  const h = request.headers
  const ip = extractIp(h)
  const userAgent = h.get("user-agent") ?? ""
  const referrer = h.get("referer")
  const country = getCountryFromHeaders(h)
  const source = clickSource(searchParams)

  // Keep the redirect fast and resilient: writes run after the response using
  // the already-resolved IDs, and a failure here must never break the
  // redirect. The counter only credits the captured target if the code still
  // maps to it; after a concurrent rename/promotion/merge it re-resolves once,
  // and analytics use whichever target was actually credited. Errors are
  // logged generically (no IP/User-Agent) to avoid leaking transient data.
  after(async () => {
    const credited = await urlService
      .countClick(shortCode, target)
      .catch(() => {
        console.error("Failed to increment click count")
        return undefined
      })
    // On counter failure, keep the route/link analytics fallback only.
    const analyticsTarget = credited === undefined ? target : credited
    if (!analyticsTarget) {
      // The link is gone, but the cache still redirected to it.
      revalidateUrlCodes([shortCode])
      return
    }
    // recordClickSafely never throws — a failure here must not break redirects.
    await analyticsService.recordClickSafely({
      urlId: analyticsTarget.urlId,
      aliasId: analyticsTarget.aliasId ?? PRIMARY_SCOPE,
      ip,
      userAgent,
      referrer,
      country,
      source: credited === undefined ? null : source,
    })
  })

  return response
}

/** Answer `/<code>+`. Hidden destinations stay hidden here too. */
async function preview(request: Request, shortCode: string) {
  const target = await findTarget(shortCode)
  if (!target) return shortUrlNotFound(request)
  const { access } = target
  const { search } = new URL(request.url)
  return previewPage(
    `/${shortCode}${search}`,
    access && !isOnline(access)
      ? { hidden: "This link is not available right now." }
      : access?.protected
        ? { hidden: "This link is protected by a password." }
        : access?.limited
          ? {
              hidden: "This link can only be opened a limited number of times.",
            }
          : { destination: destinationFor(request, target) }
  )
}

export async function GET(request: Request, { params }: Props) {
  const { shortCode } = await params
  const previewed = shortCode.match(/^(.+)(?:\+|%2B)$/i)
  if (previewed) return preview(request, previewed[1])
  const target = await findTarget(shortCode)
  if (!target) return openBioPage(request, shortCode)

  const { access } = target
  if (access && !isOnline(access)) return unavailable(request, access)
  if (target.preview && isPreviewCrawler(request.headers))
    return socialPage(
      `https://${env.DOMAIN}/${shortCode}`,
      target.preview,
      access?.protected || access?.limited ? null : target.originalUrl
    )
  if (access) {
    if (access.protected) return passwordPage()
    if (access.limited) {
      if (request.method === "HEAD" || !isVisit(request.headers))
        return limitedClicksPage()
      if (!(await urlService.consumeLimitedClick(target.urlId)))
        return unavailable(request, access)
    }
  }
  return openLink(request, shortCode, target)
}

export const HEAD = GET

const MAX_FORM_BYTES = 4096

/** The posted password, or "" when the form is too big: anyone can send one. */
async function readPassword(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_FORM_BYTES)
    return ""
  const reader = request.body?.getReader()
  if (!reader) return ""
  // The declared length can be missing, so count what arrives.
  const decoder = new TextDecoder()
  let form = ""
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_FORM_BYTES) {
        await reader.cancel()
        return ""
      }
      form += decoder.decode(value, { stream: true })
    }
  } catch {
    return ""
  }
  const password = new URLSearchParams(form + decoder.decode()).get("password")
  return password?.slice(0, 128) ?? ""
}

/** Submits of the password page and of the limited clicks page. */
export async function POST(request: Request, { params }: Props) {
  const { shortCode } = await params
  const target = await findTarget(shortCode)
  if (!target) return shortUrlNotFound(request)

  const { access } = target
  if (access) {
    if (!isOnline(access)) return unavailable(request, access)
    if (access.protected) {
      const password = await readPassword(request)
      if (!password) return passwordPage("wrong")
      const result = await urlService.checkPassword(
        target.urlId,
        password,
        analyticsService.hashVisitor(
          `password:${target.urlId}`,
          extractIp(request.headers)
        )
      )
      if (result !== "ok") return passwordPage(result)
    }
    if (access.limited && !(await urlService.consumeLimitedClick(target.urlId)))
      return unavailable(request, access)
  }
  return openLink(request, shortCode, target)
}
