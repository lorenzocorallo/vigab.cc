import { NextRequest } from "next/server"
import type { Pool } from "pg"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { resetDatabase } from "@/lib/test-postgres"

const { poolHolder, env } = vi.hoisted(() => ({
  poolHolder: { current: null as Pool | null },
  env: { MCP_TOKEN: undefined as string | undefined, DOMAIN: "vigab.cc" },
}))

vi.mock("@/env", () => ({ env }))
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  unstable_cache: <T>(cb: T) => cb,
}))
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPool: () => ({
    query: (...args: Parameters<Pool["query"]>) =>
      (poolHolder.current as Pool).query(...args),
    connect: () => (poolHolder.current as Pool).connect(),
  }),
}))

import { GET as restGet } from "@/app/api/[...ts-rest]/route"
import { POST } from "./route"

const TOKEN = "t".repeat(32)

function rpc(method: string, params: object, token = TOKEN) {
  return POST(
    new NextRequest("http://localhost:6111/api/mcp", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    })
  )
}

async function call(name: string, args: object = {}) {
  const response = await rpc("tools/call", { name, arguments: args })
  const { result } = await response.json()
  const text: string = result.content[0].text
  return { isError: Boolean(result.isError), text }
}

async function ok(name: string, args: object = {}) {
  const { isError, text } = await call(name, args)
  expect(isError, text).toBe(false)
  return text === "Done" ? null : text ? JSON.parse(text) : null
}

beforeEach(async () => {
  poolHolder.current = await resetDatabase()
  env.MCP_TOKEN = TOKEN
})

describe("MCP endpoint", () => {
  it("is off without a token and rejects a wrong one", async () => {
    expect((await rpc("tools/list", {}, "wrong")).status).toBe(401)
    env.MCP_TOKEN = undefined
    expect((await rpc("tools/list", {})).status).toBe(404)
  })

  it("does not let the token open the REST API", async () => {
    const response = await restGet(
      new NextRequest("http://localhost:6111/api/urls", {
        headers: { authorization: `Bearer ${TOKEN}` },
      })
    )
    expect(response.status).toBe(401)
  })

  it("lists the tools", async () => {
    const { result } = await (await rpc("tools/list", {})).json()
    expect(result.tools).toHaveLength(21)
  })

  it("manages links", async () => {
    await ok("create_link", { url: "https://example.org", shortCode: "promo" })
    await ok("add_alias", { shortCode: "promo", aliasCode: "sale" })
    await ok("add_tag", { shortCode: "promo", tagName: "città 2026" })
    const found = await ok("list_links", { search: "promo" })
    expect(found.urls[0]).toMatchObject({
      aliases: ["sale"],
      tags: ["città 2026"],
    })
    await ok("remove_tag", { shortCode: "promo", tagName: "città 2026" })
    expect((await ok("get_link", { shortCode: "promo" })).tags).toEqual([])
    expect(
      (await call("remove_tag", { shortCode: "promo", tagName: ".." })).isError
    ).toBe(true)
    await ok("delete_link", { shortCode: "promo" })
    expect((await call("get_link", { shortCode: "promo" })).isError).toBe(true)
  })

  it("edits the bio page without resetting other fields", async () => {
    await ok("update_bio_page", {
      display_name: "Test",
      is_published: true,
      style: { share: true },
    })
    const page = await ok("update_bio_page", {
      bio: "Hello",
      style: { corners: "sharp" },
    })
    expect(page).toMatchObject({
      display_name: "Test",
      is_published: true,
      bio: "Hello",
      style: { share: true, corners: "sharp" },
    })
    const block = await ok("add_bio_block", {
      block_type: "link",
      direct_url: "https://example.org",
      title: "Site",
    })
    await ok("update_bio_block", { id: block.id, is_active: false })
    await ok("reorder_bio_blocks", { ids: [block.id] })
    expect((await ok("get_bio")).blocks[0]).toMatchObject({
      title: "Site",
      is_active: false,
    })
    await ok("delete_bio_block", { id: block.id })
  })
})
