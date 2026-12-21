"use server"

import { z } from "zod"
import {
  type AuthContext,
  canReadUrls,
  canWriteBio,
  canWriteUrls,
  getAuthContext,
} from "./auth"
import { revalidateBio } from "./bio-cache"
import { BioError } from "./bio-service"
import { LinkWindowError } from "./link-access"
import { revalidateUrlCodes } from "./url-cache"
import { LinkEditError, urlService } from "./url-service"
import {
  type EditUrlInput,
  editUrlSchema,
  shortCodeValidator,
} from "./validations"

const UNAUTHENTICATED_ERROR = "Authentication required"
const FORBIDDEN_WRITE_ERROR = "You don't have permission to modify URLs"
const FORBIDDEN_READ_ERROR = "You don't have permission to view URLs"

function getWriteAuthError(ctx: AuthContext): string | null {
  if (!ctx.authenticated) return UNAUTHENTICATED_ERROR
  if (!canWriteUrls(ctx.roles)) return FORBIDDEN_WRITE_ERROR
  return null
}

async function assertCanReadUrls(): Promise<void> {
  const ctx = await getAuthContext()
  if (!ctx.authenticated) throw new Error(UNAUTHENTICATED_ERROR)
  if (!canReadUrls(ctx.roles)) throw new Error(FORBIDDEN_READ_ERROR)
}

export async function deleteUrlAction(
  shortCode: string
): Promise<{ error: string | null }> {
  const authError = getWriteAuthError(await getAuthContext())
  if (authError) return { error: authError }
  const code = shortCodeValidator.safeParse(shortCode)
  if (!code.success) return { error: code.error.issues[0].message }
  try {
    const deletedCodes = await urlService.deleteUrlWithCodes(code.data)
    if (!deletedCodes) return { error: "URL not found" }
    revalidateUrlCodes(deletedCodes)
    return { error: null }
  } catch (error) {
    if (error instanceof BioError && error.status === 409)
      return { error: error.message }
    throw error
  }
}

/**
 * Save the link editor. Expected failures are returned, not thrown: Next.js
 * hides the message of errors thrown by server actions in production.
 */
export async function editUrlAction(
  urlId: number,
  input: EditUrlInput
): Promise<{ error: string | null }> {
  const auth = await getAuthContext()
  const authError = getWriteAuthError(auth)
  if (authError) return { error: authError }
  const parsed = editUrlSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0].message }
  try {
    const edited = await urlService.editUrl(
      z.number().int().positive().parse(urlId),
      parsed.data,
      auth.authenticated && canWriteBio(auth.roles)
    )
    if (!edited) return { error: "This link no longer exists" }
    revalidateUrlCodes(edited.affectedCodes)
    revalidateBio()
    return { error: null }
  } catch (error) {
    // unique_violation: another request took the code in the meantime.
    if ((error as { code?: string }).code === "23505")
      return { error: "That code has just been taken. Choose another one." }
    if (error instanceof z.ZodError) return { error: error.issues[0].message }
    return {
      error:
        error instanceof LinkEditError || error instanceof LinkWindowError
          ? error.message
          : "Failed to save the link",
    }
  }
}

export async function getAliasStatsDirect(urlId: number) {
  await assertCanReadUrls()
  const id = z.number().int().positive().parse(urlId)
  return urlService.getAliasStats(id)
}
