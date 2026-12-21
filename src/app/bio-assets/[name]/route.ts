import { BIO_ASSET_TYPES } from "@/lib/bio-assets"
import { bioService } from "@/lib/bio-service"

/** Uploaded bio images. Files in public/bio-assets are served before this. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> }
) {
  const { name } = await params
  const extension = name.match(/^u-[\w-]{21}\.(webp|png|jpg)$/)?.[1]
  const data = extension && (await bioService.getAsset(name))
  if (!data) return new Response("Not found", { status: 404 })

  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type":
        BIO_ASSET_TYPES[extension as keyof typeof BIO_ASSET_TYPES],
      // Names are random and never reused, so the bytes cannot change.
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
