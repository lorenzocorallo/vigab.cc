export const BIO_ASSET_TYPES = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
} as const

/** Longest side of an upload: small files can hold pictures of any size. */
export const MAX_IMAGE_SIDE = 4096
/** Decoders refuse anything larger, also when it was uploaded before the limit. */
export const MAX_IMAGE_PIXELS = MAX_IMAGE_SIDE ** 2

type BioAssetType = keyof typeof BIO_ASSET_TYPES

/** Identify an upload from its first bytes, never from what the client says. */
export function bioAssetType(data: Buffer): BioAssetType | null {
  if (
    data.toString("latin1", 0, 4) === "RIFF" &&
    data.toString("latin1", 8, 12) === "WEBP"
  )
    return "webp"
  if (data.toString("latin1", 0, 8) === "\x89PNG\r\n\x1a\n") return "png"
  if (data.toString("latin1", 0, 3) === "\xff\xd8\xff") return "jpg"
  return null
}
