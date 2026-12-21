import { AsyncLocalStorage } from "node:async_hooks"

/**
 * Set only while the MCP route calls the REST handlers in-process, after it has
 * checked `MCP_TOKEN`. `getAuthContext()` treats that call as an admin, so the
 * token never works on `/api/*`, `/admin` or Server Actions directly.
 */
export const internalAdmin = new AsyncLocalStorage<true>()
