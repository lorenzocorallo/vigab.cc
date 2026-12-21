import { nanoid } from "nanoid"
import type { Pool, PoolClient } from "pg"
import { ZodError } from "zod"
import { bioAssetType } from "./bio-assets"
import type { BioDocumentPutInput } from "./bio-contract"
import { getPool } from "./db"
import {
  type BioBlockInput,
  type BioBlockPatch,
  BioBlockRecord,
  type BioPageInput,
  BioPageRecord,
  type RootBioPage,
} from "./schemas"
import {
  type BioPagePatch,
  bioBlockPatchSchema,
  bioBlockSchema,
  bioIdSchema,
  bioOrderSchema,
  bioPagePatchSchema,
  bioPageSchema,
  isSafeHref,
  storedBioBlockPatchSchema,
  storedBioBlockSchema,
} from "./validations"

export class BioError extends Error {
  constructor(
    public readonly status: 400 | 404 | 409,
    message: string
  ) {
    super(message)
  }
}

export function toBioError(
  error: unknown,
  operation: "write" | "deleteUrl" = "write"
): unknown {
  if (error instanceof ZodError)
    return new BioError(400, error.issues[0].message)
  const db = error as { code?: string; constraint?: string } | null
  if (db?.code === "23514")
    return new BioError(400, "Invalid bio page or block fields")
  if (
    db?.code === "23001" ||
    (db?.code === "23503" && db.constraint === "bio_blocks_url_fk")
  ) {
    return operation === "deleteUrl" || db.code === "23001"
      ? new BioError(409, "This short link is used by a bio block")
      : new BioError(400, "Short link does not exist")
  }
  return error
}

// Only pass strict Zod output here. Column names never come from request keys.
function columns(record: Record<string, unknown>) {
  const keys = Object.keys(record)
  return {
    names: keys.join(", "),
    params: keys.map((_, i) => `$${i + 1}`).join(", "),
    values: Object.values(record),
    updates: keys.map((k) => `${k} = EXCLUDED.${k}`).join(", "),
  }
}

type Db = Pick<PoolClient, "query">

async function readRoot(
  db: Db,
  publicOnly: boolean
): Promise<RootBioPage | null> {
  const { rows } = await db.query(
    `
 SELECT row_to_json(p) AS page, row_to_json(b) AS block,u.short_code
 FROM bio_pages p LEFT JOIN bio_blocks b ON b.page_id=p.id AND (NOT $1 OR b.is_active)
 LEFT JOIN urls u ON u.id=b.url_id
 WHERE p.is_root AND (NOT $1 OR p.is_published) ORDER BY b.position`,
    [publicOnly]
  )
  if (!rows.length) return null
  const page = BioPageRecord.parse(rows[0].page)
  const blocks = rows.flatMap(({ block, short_code }) => {
    if (
      !block ||
      (publicOnly && block.direct_url !== null && !isSafeHref(block.direct_url))
    )
      return []
    return [BioBlockRecord.parse({ ...block, short_code })]
  })
  return { page, blocks }
}

async function upsertPage(db: Db, input: BioPageInput) {
  const c = columns(bioPageSchema.parse(input))
  const { rows } = await db.query(
    `INSERT INTO bio_pages(is_root,${c.names}) VALUES(TRUE,${c.params})
 ON CONFLICT (is_root) WHERE is_root DO UPDATE SET ${c.updates}, updated_at=clock_timestamp() RETURNING *`,
    c.values
  )
  return BioPageRecord.parse(rows[0])
}

async function insertBlock(
  db: Db,
  pageId: number,
  input: BioBlockInput,
  position: number
) {
  const c = columns({
    ...bioBlockSchema.parse(input),
    page_id: pageId,
    position,
  })
  const { rows } = await db.query(
    `INSERT INTO bio_blocks (${c.names}) VALUES (${c.params}) RETURNING *`,
    c.values
  )
  return BioBlockRecord.parse(rows[0])
}

async function patchBlock(
  db: Db,
  pageId: number,
  id: number,
  patch: BioBlockPatch,
  position?: number
) {
  const where = [pageId, bioIdSchema.parse(id)]
  const { rows } = await db.query(
    "SELECT * FROM bio_blocks WHERE page_id=$1 AND id=$2",
    where
  )
  if (!rows.length) throw new BioError(404, "Bio block not found")
  const current = storedBioBlockPatchSchema.strip().parse(rows[0])
  const c = columns({
    ...storedBioBlockSchema.parse({
      ...current,
      ...bioBlockPatchSchema.parse(patch),
    }),
    position: position ?? rows[0].position,
  })
  const result = await db.query(
    `UPDATE bio_blocks SET (${c.names})=(${c.params}),updated_at=clock_timestamp()
 WHERE page_id=$${c.values.length + 1} AND id=$${c.values.length + 2} RETURNING *`,
    [...c.values, ...where]
  )
  return BioBlockRecord.parse(result.rows[0])
}

export class BioService {
  private pool: Pool
  constructor(opts?: { pool?: Pool }) {
    this.pool = opts?.pool ?? getPool()
  }

  getRootBioPage(publicOnly = false) {
    return readRoot(this.pool, publicOnly)
  }

  async upsertRootBioPage(input: BioPageInput) {
    try {
      return await upsertPage(this.pool, input)
    } catch (error) {
      throw toBioError(error)
    }
  }

  /** One statement, so overlapping patches keep each other's fields. */
  async patchRootBioPage(input: BioPagePatch) {
    try {
      const patch = bioPagePatchSchema.parse(input)
      // Column names come from the strict schema, never from request keys.
      const set = Object.keys(patch).map((key, i) =>
        key === "style"
          ? `style = style || $${i + 1}::jsonb`
          : `${key} = $${i + 1}`
      )
      set.push("updated_at = clock_timestamp()")
      const { rows } = await this.pool.query(
        `UPDATE bio_pages SET ${set.join(", ")} WHERE is_root RETURNING *`,
        Object.values(patch)
      )
      if (rows.length) return BioPageRecord.parse(rows[0])
      return await upsertPage(this.pool, bioPageSchema.parse(patch))
    } catch (error) {
      throw toBioError(error)
    }
  }

  private async mutate<T>(
    fn: (client: PoolClient, pageId: number) => Promise<T>
  ) {
    const client = await this.pool.connect()
    try {
      await client.query("BEGIN")
      const { rows } = await client.query(
        "SELECT id FROM bio_pages WHERE is_root FOR UPDATE"
      )
      if (!rows.length) throw new BioError(404, "Bio page not found")
      const result = await fn(client, rows[0].id)
      await client.query(
        "UPDATE bio_pages SET updated_at=clock_timestamp() WHERE id=$1",
        [rows[0].id]
      )
      await client.query("COMMIT")
      return result
    } catch (error) {
      await client.query("ROLLBACK")
      throw toBioError(error)
    } finally {
      client.release()
    }
  }

  createBlock(input: BioBlockInput) {
    return this.mutate(async (client, pageId) => {
      const { rows } = await client.query(
        "SELECT COALESCE(MAX(position),-1)+1 AS next FROM bio_blocks WHERE page_id=$1",
        [pageId]
      )
      return insertBlock(client, pageId, input, rows[0].next)
    })
  }

  updateBlock(id: number, patch: BioBlockPatch) {
    return this.mutate((client, pageId) =>
      patchBlock(client, pageId, id, patch)
    )
  }

  /** Replace the page and its whole block list, or change nothing at all. */
  async saveDocument(input: BioDocumentPutInput): Promise<RootBioPage> {
    const client = await this.pool.connect()
    try {
      await client.query("BEGIN")
      const { rows } = await client.query(
        "SELECT id, updated_at FROM bio_pages WHERE is_root FOR UPDATE"
      )
      const current = rows.length ? +new Date(rows[0].updated_at) : null
      const expected = input.revision ? +new Date(input.revision) : null
      if (current !== expected)
        throw new BioError(
          409,
          "The bio was changed somewhere else. Reload it before saving."
        )

      const page = await upsertPage(client, input.page)
      const keep = input.blocks.flatMap(({ id }) => (id ? [id] : []))
      if (new Set(keep).size !== keep.length)
        throw new BioError(400, "Include each block at most once")
      await client.query(
        "DELETE FROM bio_blocks WHERE page_id=$1 AND NOT (id = ANY($2::int[]))",
        [page.id, keep]
      )
      for (const [position, { id, fields }] of input.blocks.entries()) {
        if (id) await patchBlock(client, page.id, id, fields, position)
        else
          await insertBlock(
            client,
            page.id,
            bioBlockSchema.parse(fields),
            position
          )
      }
      const root = await readRoot(client, false)
      if (!root) throw new BioError(404, "Bio page not found")
      await client.query("COMMIT")
      return root
    } catch (error) {
      await client.query("ROLLBACK")
      throw toBioError(error)
    } finally {
      client.release()
    }
  }

  /** Store an uploaded image and return the path it is served from. */
  async createAsset(data: Buffer) {
    const type = bioAssetType(data)
    if (!type) throw new BioError(400, "Upload a WebP, PNG or JPEG image")
    if (data.length > 1024 * 1024)
      throw new BioError(400, "The image is larger than 1 MB")
    // Uploads nobody saved. The day of grace covers editors still open.
    await this.pool.query(
      `DELETE FROM bio_assets a WHERE created_at < now() - interval '1 day'
 AND NOT EXISTS (SELECT 1 FROM bio_pages WHERE avatar_url='/bio-assets/' || a.name)
 AND NOT EXISTS (SELECT 1 FROM bio_blocks WHERE image_url='/bio-assets/' || a.name)
 AND NOT EXISTS (SELECT 1 FROM urls WHERE og_image='/bio-assets/' || a.name)`
    )
    const name = `u-${nanoid()}.${type}`
    await this.pool.query("INSERT INTO bio_assets(name,data) VALUES($1,$2)", [
      name,
      data,
    ])
    return `/bio-assets/${name}`
  }

  async getAsset(name: string): Promise<Uint8Array | null> {
    const { rows } = await this.pool.query(
      "SELECT data FROM bio_assets WHERE name=$1",
      [name]
    )
    return rows[0]?.data ?? null
  }

  deleteBlock(id: number) {
    return this.mutate(async (client, pageId) => {
      const result = await client.query(
        "DELETE FROM bio_blocks WHERE page_id=$1 AND id=$2",
        [pageId, bioIdSchema.parse(id)]
      )
      if (!result.rowCount) throw new BioError(404, "Bio block not found")
    })
  }

  reorderBlocks(input: { ids: number[] }) {
    return this.mutate(async (client, pageId) => {
      const { ids } = bioOrderSchema.parse(input)
      const set = new Set(ids)
      const { rows } = await client.query(
        "SELECT id FROM bio_blocks WHERE page_id=$1",
        [pageId]
      )
      if (
        set.size !== ids.length ||
        rows.length !== ids.length ||
        rows.some((r) => !set.has(r.id))
      )
        throw new BioError(400, "Include each block of this page exactly once")
      await client.query(
        `UPDATE bio_blocks b SET position=seq.n-1,updated_at=clock_timestamp()
 FROM unnest($2::int[]) WITH ORDINALITY AS seq(id,n) WHERE b.page_id=$1 AND b.id=seq.id`,
        [pageId, ids]
      )
    })
  }
}
export const bioService = new BioService()
