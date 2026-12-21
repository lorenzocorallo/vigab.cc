export const BIO_ASSET_TYPES = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
} as const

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
