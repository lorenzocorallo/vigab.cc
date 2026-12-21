export type BioEmbed = {
  provider: "YouTube" | "Spotify" | "Cal.com"
  /** Address of the iframe, always on the provider's own host. */
  src: string
  shape: "video" | "audio" | "list" | "booking"
}

/** The player or calendar behind a link, or null when it cannot be embedded. */
export function parseEmbed(raw: string | null | undefined): BioEmbed | null {
  let url: URL
  try {
    url = new URL(raw ?? "")
  } catch {
    return null
  }
  if (url.protocol !== "https:" || url.port || url.username) return null
  const host = url.hostname.replace(/^(www|m|music)\./, "")
  const path = url.pathname.split("/").filter(Boolean)

  if (host === "youtube.com" || host === "youtu.be") {
    const player = "https://www.youtube-nocookie.com/embed/"
    const video =
      host === "youtu.be"
        ? path[0]
        : path[0] === "watch"
          ? url.searchParams.get("v")
          : ["shorts", "live", "embed"].includes(path[0])
            ? path[1]
            : null
    if (video && /^[\w-]{11}$/.test(video))
      return {
        provider: "YouTube",
        src: `${player}${video}?autoplay=1`,
        shape: "video",
      }
    const list = path[0] === "playlist" ? url.searchParams.get("list") : null
    return list && /^[\w-]{10,64}$/.test(list)
      ? {
          provider: "YouTube",
          src: `${player}videoseries?list=${list}`,
          shape: "video",
        }
      : null
  }

  if (host === "open.spotify.com") {
    // Shared links can start with the language, as in /intl-it/track/…
    const [type, id] = path[0]?.startsWith("intl-") ? path.slice(1) : path
    if (
      !/^(track|episode|album|playlist|artist|show)$/.test(type ?? "") ||
      !/^[a-zA-Z\d]{16,32}$/.test(id ?? "")
    )
      return null
    return {
      provider: "Spotify",
      src: `https://open.spotify.com/embed/${type}/${id}`,
      shape: type === "track" || type === "episode" ? "audio" : "list",
    }
  }

  if (/^([\w-]+\.)?cal\.com$/.test(host) && path.length)
    return {
      provider: "Cal.com",
      // Their /embed address stays blank without their script.
      src: `https://${url.hostname}/${path.join("/")}`,
      shape: "booking",
    }
  return null
}
