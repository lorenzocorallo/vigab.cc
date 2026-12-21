const githubRoutes = new Set([
  "topics",
  "features",
  "collections",
  "orgs",
  "users",
  "settings",
  "marketplace",
  "sponsors",
  "search",
  "explore",
  "trending",
  "enterprise",
  "events",
  "apps",
  "organizations",
  "login",
  "security",
  "about",
  "resources",
  "solutions",
  "site",
])

/** `owner/name` of a repository on GitHub, GitLab or Codeberg. */
export function repositoryPath(href: string) {
  const match = href.match(
    /^https?:\/\/(?:www\.)?(github\.com|gitlab\.com|codeberg\.org)\/([\w.-]+(?:\/[\w.-]+)+)\/?(?:[?#].*)?$/i
  )
  if (!match) return null
  const host = match[1].toLowerCase()
  const path = match[2]
  const parts = path.split("/")
  if (parts.some((part) => ["-", ".", ".."].includes(part))) return null
  if (host !== "gitlab.com" && parts.length !== 2) return null
  if (host === "github.com" && githubRoutes.has(parts[0].toLowerCase()))
    return null
  if (
    host === "gitlab.com" &&
    ["groups", "users", "explore", "help", "projects"].includes(
      parts[0].toLowerCase()
    )
  )
    return null
  return path
}

/** The same, only for GitHub. */
export function githubRepository(href: string) {
  return /^https?:\/\/(?:www\.)?github\.com\//i.test(href)
    ? repositoryPath(href)
    : null
}
