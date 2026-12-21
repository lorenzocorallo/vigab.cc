import { initContract } from "@ts-rest/core"
import z from "zod"
import { BioBlockRecord, BioPageRecord } from "./schemas"
import {
  BIO_BENTO_SIZES,
  bioBlockPatchSchema,
  bioBlockSchema,
  bioDocumentBlocksSchema,
  bioIdSchema,
  bioOrderSchema,
  bioPagePatchSchema,
  bioPageSchema,
} from "./validations"

const c = initContract()

const APIError = z.object({ error: z.string() })

type WithoutDefault<T extends z.ZodTypeAny> = T extends z.ZodDefault<
  infer Inner
>
  ? Inner
  : T

type BioPagePutShape = {
  [K in keyof typeof bioPageSchema.shape]: WithoutDefault<
    (typeof bioPageSchema.shape)[K]
  >
}

/**
 * Full-replacement body schema for `PUT /bio/page`. Strips all defaults from
 * `bioPageSchema` so partial payloads fail validation with 400 instead of
 * resetting omitted fields (such as `is_published`) back to their defaults.
 */
export const bioPagePutSchema = z
  .object(
    Object.fromEntries(
      Object.entries(bioPageSchema.shape).map(([key, schema]) => [
        key,
        schema instanceof z.ZodDefault ? schema.removeDefault() : schema,
      ])
    ) as BioPagePutShape
  )
  .strict()

export const bioBlockIdParamSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(2147483647)

const bioTimestamp = z.union([z.date(), z.string().datetime({ offset: true })])

/**
 * Redacted block representation returned to callers with `bio:read` but without
 * `urls:read` when a block references a short link: omits `url_id` and
 * `short_code` and exposes only the opaque `hasShortLink: true` flag.
 */
export const OpaqueBioBlockRecord = z.object({
  id: bioIdSchema,
  page_id: bioIdSchema,
  position: z.number().int(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
  block_type: z.enum(["link", "social", "image"]),
  bento_size: z.enum(BIO_BENTO_SIZES),
  is_active: z.boolean(),
  is_featured: z.boolean(),
  starts_at: bioTimestamp.nullable(),
  ends_at: bioTimestamp.nullable(),
  direct_url: z.null(),
  title: z.string().max(80),
  subtitle: z.string().max(140).nullable(),
  content: z.null(),
  icon_key: z.string().max(40).nullable(),
  image_url: z.string().nullable(),
  image_alt: z.string().max(140).nullable(),
  color: z.string().nullable(),
  hasShortLink: z.literal(true),
})

export const BioBlockResponse = z.union([BioBlockRecord, OpaqueBioBlockRecord])

export const BioPageWithBlocksResponse = z.object({
  page: BioPageRecord,
  blocks: z.array(BioBlockResponse),
})

export const bioDocumentPutSchema = z
  .object({
    /** `page.updated_at` the edit started from; null when no page existed. */
    revision: z.string().datetime({ offset: true }).nullable(),
    page: bioPagePutSchema,
    blocks: bioDocumentBlocksSchema,
  })
  .strict()

export type BioDocumentPutInput = z.infer<typeof bioDocumentPutSchema>
export type BioPagePutInput = z.infer<typeof bioPagePutSchema>
export type OpaqueBioBlock = z.infer<typeof OpaqueBioBlockRecord>
export type BioBlockApiResponse = z.infer<typeof BioBlockResponse>
export type BioPageWithBlocksApiResponse = z.infer<
  typeof BioPageWithBlocksResponse
>

export const bioContract = c.router({
  stats: {
    method: "GET",
    path: "/bio/stats",
    responses: {
      200: z.object({
        views: z.number(),
        unique_views: z.number(),
        /** Through short links. Null for callers without `urls:read`. */
        clicks: z.number().nullable(),
        /** On all other blocks. */
        direct_clicks: z.number(),
      }),
    },
    summary: "Get bio page views and clicks over the last 30 days",
  },
  blockClicks: {
    method: "GET",
    path: "/bio/block-clicks",
    responses: { 200: z.record(z.string(), z.number()) },
    summary:
      "Get clicks per bio block over the last 30 UTC days; short link blocks need urls:read",
  },
  clickCounts: {
    method: "POST",
    path: "/bio/clicks",
    body: z.object({ ids: z.array(bioIdSchema) }),
    responses: { 200: z.record(z.string(), z.number()), 400: APIError },
    summary: "Get bio clicks per URL over the last 30 UTC days",
  },
  getPage: {
    method: "GET",
    path: "/bio/page",
    responses: {
      200: BioPageWithBlocksResponse,
      404: APIError,
    },
    summary: "Get the root bio page and all its blocks",
  },
  upsertPage: {
    method: "PUT",
    path: "/bio/page",
    body: bioPagePutSchema,
    responses: {
      200: BioPageRecord,
      400: APIError,
    },
    summary: "Create or replace the root bio page",
  },
  patchPage: {
    method: "PATCH",
    path: "/bio/page",
    body: bioPagePatchSchema,
    responses: {
      200: BioPageRecord,
      400: APIError,
    },
    summary:
      "Change only the given fields of the root bio page, creating it if missing",
  },
  saveDocument: {
    method: "PUT",
    path: "/bio/document",
    body: bioDocumentPutSchema,
    responses: {
      200: BioPageWithBlocksResponse,
      400: APIError,
      404: APIError,
      409: APIError,
    },
    summary: "Save the root bio page and all its blocks in one transaction",
  },
  uploadAsset: {
    method: "POST",
    path: "/bio/assets",
    body: z.object({ data: z.string().max(1_400_000) }).strict(),
    responses: {
      201: z.object({ url: z.string() }),
      400: APIError,
    },
    summary: "Upload a base64 WebP, PNG or JPEG image of at most 1 MiB",
  },
  createBlock: {
    method: "POST",
    path: "/bio/blocks",
    body: bioBlockSchema,
    responses: {
      201: BioBlockRecord,
      400: APIError,
      404: APIError,
    },
    summary: "Append a new block to the root bio page",
  },
  updateBlock: {
    method: "PATCH",
    path: "/bio/blocks/:id",
    pathParams: z.object({ id: bioBlockIdParamSchema }),
    body: bioBlockPatchSchema,
    responses: {
      200: BioBlockResponse,
      400: APIError,
      404: APIError,
    },
    summary: "Partially update a bio block",
  },
  deleteBlock: {
    method: "DELETE",
    path: "/bio/blocks/:id",
    pathParams: z.object({ id: bioBlockIdParamSchema }),
    responses: {
      204: z.void(),
      404: APIError,
    },
    summary: "Delete a bio block",
  },
  reorderBlocks: {
    method: "PUT",
    path: "/bio/blocks/order",
    body: bioOrderSchema,
    responses: {
      204: z.void(),
      400: APIError,
      404: APIError,
    },
    summary: "Reorder all blocks of the root bio page",
  },
})
