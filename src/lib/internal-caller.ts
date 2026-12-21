import { AsyncLocalStorage } from "node:async_hooks"
import type { Grant } from "./auth"

/**
 * What the caller may do, set only while a REST handler runs for a caller that
 * was already verified by something other than the session cookie: the MCP
 * route (access token) or `/api/*` (API token). `/admin` and Server Actions
 * never run inside it, so tokens do not work there.
 */
export const verifiedCaller = new AsyncLocalStorage<readonly Grant[]>()
