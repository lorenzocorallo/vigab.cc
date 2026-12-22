import { readFile } from "node:fs/promises"
import path from "node:path"
import { ImageResponse } from "next/og"
import sharp from "sharp"
import { resolveBioLook } from "@/components/bio/bio-presentation"
import { env } from "@/env"
import { getBioPageCached } from "@/lib/bio-cache"
import { localizeBio, pickLanguage } from "@/lib/bio-language"
import { bioPath, PREVIEW_SIZE } from "@/lib/bio-seo"
import { bioService } from "@/lib/bio-service"
import { ImageScene, imageBackground } from "./bio-image-art"

const PHOTO = 300
const RADIUS = { circle: PHOTO / 2, squircle: 76, square: 0 }

const font = (file: string) =>
  readFile(path.join(process.cwd(), "src/assets", file))

/** The photo as a data URI. The renderer cannot decode WebP, so convert it. */
async function photo(url: string | null) {
  const name = url?.match(/^\/bio-assets\/([\w-]+\.(png|jpg|webp))$/)?.[1]
  if (!name) return null
  try {
    const data = name.startsWith("u-")
      ? await bioService.getAsset(name)
      : await readFile(path.join(process.cwd(), "public/bio-assets", name))
    if (!data) return null
    const png = await sharp(data)
      .resize(PHOTO * 2, PHOTO * 2, { fit: "cover" })
      .png()
      .toBuffer()
    return `data:image/png;base64,${png.toString("base64")}`
  } catch {
    // A preview without the photo is better than none.
    return null
  }
}

const clamp = (lines: number) =>
  ({
    display: "block",
    flexShrink: 0,
    lineClamp: lines,
    wordBreak: "break-word",
  }) as const

/** Link preview of a bio page; `null` is the main one. */
export async function bioImage(slug: string | null, lang: string | null) {
  const data = await getBioPageCached(slug)
  if (!data) return new Response("Not found", { status: 404 })
  const { page } = localizeBio(data, pickLanguage(data.page, null, lang))

  const look = resolveBioLook({
    ...page,
    // One image serves everybody, so it keeps the colors of the theme.
    style: { ...page.style, scheme: "theme" },
  })
  const colors = look.vars as Record<string, string>
  const background = look.attributes["data-background"]
  // A custom background derives its secondary color with color-mix(), which the
  // renderer does not understand.
  const muted = page.style.base_color
    ? colors["--bio-text"]
    : colors["--bio-muted"]
  const [image, regular, bold] = await Promise.all([
    photo(page.avatar_url),
    font("noto-sans-Regular.woff"),
    font("noto-sans-Bold.woff"),
  ])
  const { length } = page.display_name

  // Every text has a line limit, so the tallest case still fits: chats show
  // this small, and anything that overflows would be drawn over the rest.
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        alignItems: "center",
        width: "100%",
        height: "100%",
        padding: "0 80px",
        backgroundColor: colors["--bio-background"],
        ...imageBackground(
          background,
          colors["--bio-accent"],
          colors["--bio-text"]
        ),
        color: colors["--bio-text"],
        borderBottom: `20px solid ${colors["--bio-accent"]}`,
        fontFamily: "Noto Sans",
      }}
    >
      <ImageScene
        background={background}
        accent={colors["--bio-accent"]}
        base={colors["--bio-background"]}
      />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minWidth: 0,
        }}
      >
        <div
          style={{
            ...clamp(2),
            fontSize: length > 32 ? 56 : length > 18 ? 68 : 84,
            fontWeight: 700,
            lineHeight: 1.15,
            letterSpacing: "-0.02em",
          }}
        >
          {page.display_name}
        </div>
        {page.bio && (
          <div
            style={{
              ...clamp(5),
              fontSize: 32,
              lineHeight: 1.4,
              marginTop: 24,
              color: muted,
            }}
          >
            {page.bio.replace(/\s+/g, " ")}
          </div>
        )}
        <div
          style={{
            ...clamp(1),
            fontSize: 32,
            fontWeight: 700,
            marginTop: 32,
            color: colors["--bio-accent"],
          }}
        >
          {env.NEXT_PUBLIC_DOMAIN + (slug ? bioPath(slug) : "")}
        </div>
      </div>
      {image && (
        // biome-ignore lint/performance/noImgElement: rendered to a PNG
        <img
          src={image}
          alt=""
          width={PHOTO}
          height={PHOTO}
          style={{
            flexShrink: 0,
            marginLeft: 64,
            borderRadius: RADIUS[page.style.avatar_shape],
          }}
        />
      )}
    </div>,
    {
      ...PREVIEW_SIZE,
      fonts: [
        { name: "Noto Sans", data: regular, weight: 400 },
        { name: "Noto Sans", data: bold, weight: 700 },
      ],
    }
  )
}
