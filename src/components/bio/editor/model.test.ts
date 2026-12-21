import { expect, it } from "vitest"
import { bioDocumentPutSchema } from "@/lib/bio-contract"
import {
  type Block,
  blockBody,
  blockProblem,
  type Doc,
  describeLink,
  documentBody,
  emptyBlock,
  historyReducer,
  linkedIds,
  normalizeDestination,
  pageBody,
  reorder,
  startHistory,
} from "./model"

const block = (key: string, patch: Partial<Block> = {}): Block => ({
  ...emptyBlock,
  key,
  ...patch,
})
const doc = (...blocks: Block[]): Doc => ({
  page: pageBody({ display_name: "Name" }),
  blocks,
})

it("moves blocks without mutating the source and deduplicates URL ids", () => {
  const blocks = [7, 4, 7, null].map((url_id, id) =>
    block(String(id), { id, url_id })
  )
  expect(linkedIds(blocks)).toEqual([4, 7])
  expect(reorder(blocks, 0, 2).map((b) => b.id)).toEqual([1, 2, 0, 3])
  expect(reorder(blocks, 0, -1)).toBe(blocks)
  expect(blocks[0].id).toBe(0)
})

it("omits opaque targets and explicitly clears a replaced target", () => {
  const patch = blockBody(block("a", { opaque: true }))
  expect(patch).not.toHaveProperty("url_id")
  expect(patch).not.toHaveProperty("direct_url")
  expect(
    blockBody(block("a", { direct_url: "https://example.org" }))
  ).toMatchObject({ url_id: null, direct_url: "https://example.org" })
})

it("preserves an unchanged legacy icon and includes intentional changes", () => {
  const saved = block("a", { id: 1, icon_key: "unknown" })
  expect(blockBody({ ...saved, title: "Edited" }, saved)).not.toHaveProperty(
    "icon_key"
  )
  expect(blockBody({ ...saved, icon_key: null }, saved)).toHaveProperty(
    "icon_key",
    null
  )
})

it("builds a valid document and re-adds blocks the server no longer has", () => {
  const kept = block("a", { id: 1, block_type: "text" })
  const gone = block("b", { id: 2, block_type: "text" })
  const body = documentBody(doc(gone, kept), doc(kept), null)
  expect(bioDocumentPutSchema.parse(body).blocks.map((b) => b.id)).toEqual([
    null,
    1,
  ])
})

it.each([
  ["example.com/a", "https://example.com/a"],
  [" me@example.com ", "mailto:me@example.com"],
  ["+39 333 1234567", "tel:+393331234567"],
  ["http://example.com", "http://example.com"],
  ["  ", null],
])("reads %s as a destination", (raw, href) => {
  expect(normalizeDestination(raw)).toBe(href)
})

it("recognizes pasted links by host only", () => {
  expect(describeLink("https://www.instagram.com/me/")).toEqual({
    title: "Instagram",
    subtitle: "@me",
    icon_key: "instagram",
  })
  expect(describeLink("https://github.com/me/tool").icon_key).toBe("repository")
  expect(describeLink("https://notgithub.com/me/tool")).toMatchObject({
    title: "notgithub.com",
    icon_key: "globe",
  })
  expect(describeLink("mailto:a@b.it?subject=x").subtitle).toBe("a@b.it")
})

it("explains what a block is missing", () => {
  expect(blockProblem(block("a"))).toMatch(/destination/)
  expect(blockProblem(block("a", { opaque: true }))).toBeNull()
  expect(
    blockProblem(block("a", { direct_url: "javascript:alert(1)" }))
  ).toMatch(/web, email/)
  expect(blockProblem(block("a", { block_type: "image" }))).toMatch(/image/)
  expect(
    blockProblem(
      block("a", {
        block_type: "text",
        starts_at: "2026-02-01T00:00:00Z",
        ends_at: "2026-01-01T00:00:00Z",
      })
    )
  ).toMatch(/end/)
})

it("groups typing into one undo step and keeps saved ids across undo", () => {
  const rename = (title: string, at: number) => ({
    type: "change" as const,
    tag: "title",
    at,
    doc: (d: Doc) => ({ ...d, blocks: [{ ...d.blocks[0], title }] }),
  })
  let state = startHistory(doc(block("a")))
  state = historyReducer(state, rename("H", 0))
  state = historyReducer(state, rename("Hi", 300))
  state = historyReducer(state, rename("Hi you", 5000))
  expect(state.past).toHaveLength(2)

  state = historyReducer(state, { type: "saved", ids: new Map([["a", 9]]) })
  state = historyReducer(state, { type: "undo" })
  expect(state.present.blocks[0]).toMatchObject({ id: 9, title: "Hi" })
  state = historyReducer(state, { type: "undo" })
  expect(state.present.blocks[0]).toMatchObject({ id: 9, title: "" })
  state = historyReducer(state, { type: "redo" })
  expect(state.present.blocks[0].title).toBe("Hi")
})
