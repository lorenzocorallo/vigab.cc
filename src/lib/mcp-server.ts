import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { GetUrlsQueryParams } from "./schemas"
import {
  bioBlockPatchSchema,
  bioIdSchema,
  bioPageSchema,
  bioStyleSchema,
  createUrlSchema,
  destinationSchema,
  newShortCodeValidator,
  shortCodeValidator,
  tagSchema,
} from "./validations"

export type ApiCall = (
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown
) => Promise<Response>

const code = shortCodeValidator.describe("Short code or alias of the link")
const primaryCode = shortCodeValidator.describe(
  "Primary short code of the link (not an alias)"
)
// "." and ".." would be resolved as path segments and hit another route.
const tagName = tagSchema.shape.tagName.refine(
  (tag) => tag !== "." && tag !== "..",
  "Invalid tag name"
)
const blockId = bioIdSchema.describe("Block id, from get_bio")

const link = (shortCode: string) => `/urls/${encodeURIComponent(shortCode)}`

async function result(response: Response) {
  const text = response.status === 204 ? "Done" : await response.text()
  return {
    content: [{ type: "text" as const, text }],
    isError: !response.ok,
  }
}

const READ = { readOnlyHint: true }
const WRITE = { readOnlyHint: false, destructiveHint: false }
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true }

/** MCP tools over the REST API: validation and cache handling stay there. */
export function createMcpServer(api: ApiCall, domain: string) {
  const server = new McpServer(
    { name: "vigab.cc", version: "1.0.0" },
    {
      instructions: `Manage the short links and the bio page of ${domain}. Short URLs are https://${domain}/<code>. The bio page is https://${domain}/.`,
    }
  )

  function tool<Shape extends z.ZodRawShape>(
    name: string,
    description: string,
    annotations: typeof READ | typeof WRITE | typeof DESTRUCTIVE,
    inputSchema: Shape,
    run: (input: z.objectOutputType<Shape, z.ZodTypeAny>) => Promise<Response>
  ) {
    server.registerTool(
      name,
      { description, annotations, inputSchema: z.object(inputSchema).strict() },
      // biome-ignore lint/suspicious/noExplicitAny: the SDK validates input
      async (input: any) => result(await run(input))
    )
  }

  // ── Short links ──────────────────────────────────────────────────────────

  tool(
    "list_links",
    "List and search short links, paginated. customOnly keeps starred links.",
    READ,
    GetUrlsQueryParams.shape,
    (input) => {
      const query = new URLSearchParams()
      for (const [key, value] of Object.entries(input)) {
        // The API coerces any non-empty string to true, so never send "false".
        if (value !== undefined && value !== false)
          query.set(key, String(value))
      }
      return api("GET", `/urls?${query}`)
    }
  )
  tool("get_link", "Get one short link.", READ, { shortCode: code }, (i) =>
    api("GET", link(i.shortCode))
  )
  tool(
    "create_link",
    "Create a short link. Without shortCode one is generated.",
    WRITE,
    createUrlSchema.shape,
    (input) => api("POST", "/urls", input)
  )
  tool(
    "update_link",
    "Change where a short link points.",
    DESTRUCTIVE,
    { shortCode: primaryCode, url: destinationSchema },
    ({ shortCode, url }) => api("PUT", link(shortCode), { url })
  )
  tool(
    "star_link",
    "Star or unstar a short link.",
    WRITE,
    { shortCode: primaryCode, is_starred: z.boolean() },
    ({ shortCode, is_starred }) => api("PATCH", link(shortCode), { is_starred })
  )
  tool(
    "delete_link",
    "Permanently delete a short link with its aliases, tags and analytics.",
    DESTRUCTIVE,
    { shortCode: primaryCode },
    (i) => api("DELETE", link(i.shortCode))
  )
  tool("list_tags", "List all tags in use.", READ, {}, () =>
    api("GET", "/tags")
  )
  tool(
    "add_tag",
    "Add a tag to a link.",
    WRITE,
    { shortCode: code, tagName },
    (i) => api("POST", `${link(i.shortCode)}/tags`, { tagName: i.tagName })
  )
  tool(
    "remove_tag",
    "Remove a tag from a link.",
    DESTRUCTIVE,
    { shortCode: code, tagName },
    (i) =>
      api(
        "DELETE",
        `${link(i.shortCode)}/tags/${encodeURIComponent(i.tagName)}`
      )
  )
  tool(
    "add_alias",
    "Add another code for a link. If the alias is an existing short link, it is merged into this one.",
    DESTRUCTIVE,
    { shortCode: code, aliasCode: newShortCodeValidator },
    (i) =>
      api("POST", `${link(i.shortCode)}/aliases`, { aliasCode: i.aliasCode })
  )
  tool(
    "remove_alias",
    "Remove an alias; its short URL stops working.",
    DESTRUCTIVE,
    { shortCode: code, aliasCode: shortCodeValidator },
    (i) => api("DELETE", `${link(i.shortCode)}/aliases/${i.aliasCode}`)
  )
  tool(
    "promote_alias",
    "Make an alias the primary short code of its link.",
    WRITE,
    { shortCode: code, aliasCode: shortCodeValidator },
    (i) =>
      api("POST", `${link(i.shortCode)}/aliases/${i.aliasCode}/promote`, {})
  )
  tool(
    "get_link_analytics",
    "Get aggregated clicks, unique visitors and countries of a link.",
    READ,
    { shortCode: code },
    (i) => api("GET", `${link(i.shortCode)}/analytics`)
  )

  // ── Bio page ─────────────────────────────────────────────────────────────

  tool(
    "get_bio",
    "Get the bio page and all its blocks in display order.",
    READ,
    {},
    () => api("GET", "/bio/page")
  )
  tool(
    "get_bio_stats",
    "Get bio page views and short link clicks over the last 30 days.",
    READ,
    {},
    () => api("GET", "/bio/stats")
  )
  tool(
    "get_bio_link_clicks",
    "Get clicks coming from the bio page over the last 30 days, per link id.",
    READ,
    { ids: z.array(bioIdSchema).describe("Link ids (url_id)") },
    ({ ids }) => api("POST", "/bio/clicks", { ids })
  )
  tool(
    "update_bio_page",
    "Change the bio page profile, look or publication. Only the given fields change; creating the page needs display_name.",
    DESTRUCTIVE,
    {
      ...bioPageSchema.partial().shape,
      style: bioStyleSchema.partial().optional(),
    },
    async (input) => {
      const current = await api("GET", "/bio/page")
      if (!current.ok && current.status !== 404) return current
      const page: Record<string, unknown> = current.ok
        ? (await current.json()).page
        : {}
      const kept = Object.fromEntries(
        Object.keys(bioPageSchema.shape)
          .filter((key) => key in page)
          .map((key) => [key, page[key]])
      )
      const merged = {
        ...kept,
        ...input,
        style: { ...(page.style as object), ...input.style },
      }
      return api("PUT", "/bio/page", bioPageSchema.parse(merged))
    }
  )
  tool(
    "add_bio_block",
    "Append a block. link and social need url_id (a short link id) or direct_url; image needs image_url.",
    WRITE,
    {
      ...bioBlockPatchSchema.shape,
      block_type: bioBlockPatchSchema.shape.block_type.unwrap(),
    },
    (input) => api("POST", "/bio/blocks", input)
  )
  tool(
    "update_bio_block",
    "Change some fields of a block, e.g. is_active to hide it.",
    DESTRUCTIVE,
    { id: blockId, ...bioBlockPatchSchema.shape },
    ({ id, ...patch }) => api("PATCH", `/bio/blocks/${id}`, patch)
  )
  tool(
    "delete_bio_block",
    "Delete a block.",
    DESTRUCTIVE,
    { id: blockId },
    ({ id }) => api("DELETE", `/bio/blocks/${id}`)
  )
  tool(
    "reorder_bio_blocks",
    "Set the display order. ids must list every block exactly once.",
    WRITE,
    { ids: z.array(bioIdSchema) },
    ({ ids }) => api("PUT", "/bio/blocks/order", { ids })
  )

  return server
}
