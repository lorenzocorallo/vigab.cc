import { readFile } from "node:fs/promises"
import path from "node:path"
import { ImageResponse } from "next/og"
import { resolveBioLook } from "@/components/bio/bio-presentation"
import { env } from "@/env"
import { getBioPageCached } from "@/lib/bio-cache"
import { bioPath } from "@/lib/bio-seo"
import { bioService } from "@/lib/bio-service"

export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

/** The photo as a data URI. The renderer cannot decode WebP, so skip those. */
async function photo(url: string | null) {
  const match = url?.match(/^\/bio-assets\/([\w-]+\.(png|jpg))$/)
  if (!match) return null
  const [, name, extension] = match
  const data = name.startsWith("u-")
    ? await bioService.getAsset(name)
    : await readFile(path.join(process.cwd(), "public/bio-assets", name)).catch(
        () => null
      )
  if (!data) return null
  const type = extension === "png" ? "image/png" : "image/jpeg"
  return `data:${type};base64,${Buffer.from(data).toString("base64")}`
}

/** Link preview of a bio page; `null` is the main one. */
export async function bioImage(slug: string | null) {
  const page = (await getBioPageCached(slug))?.page
  if (!page) return new Response("Not found", { status: 404 })

  const look = resolveBioLook(page)
  const colors = look.vars as Record<string, string>
  // A custom background derives its secondary color with color-mix(), which the
  // renderer does not understand.
  const muted = page.style.base_color
    ? colors["--bio-text"]
    : colors["--bio-muted"]
  const image = await photo(page.avatar_url)

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        width: "100%",
        height: "100%",
        padding: 90,
        background: colors["--bio-background"],
        color: colors["--bio-text"],
        borderBottom: `24px solid ${colors["--bio-accent"]}`,
      }}
    >
      {image && (
        // biome-ignore lint/performance/noImgElement: rendered to a PNG
        <img
          src={image}
          alt=""
          width={160}
          height={160}
          style={{ borderRadius: 40, marginBottom: 40, objectFit: "cover" }}
        />
      )}
      <div style={{ display: "flex", fontSize: 84 }}>{page.display_name}</div>
      {page.bio && (
        <div
          style={{ display: "flex", fontSize: 36, marginTop: 24, color: muted }}
        >
          {page.bio.slice(0, 160)}
        </div>
      )}
      <div
        style={{
          display: "flex",
          fontSize: 28,
          marginTop: 40,
          color: colors["--bio-accent"],
        }}
      >
        {env.NEXT_PUBLIC_DOMAIN + (slug ? bioPath(slug) : "")}
      </div>
    </div>,
    size
  )
}
