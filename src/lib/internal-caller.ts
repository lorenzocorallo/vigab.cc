import { AsyncLocalStorage } from "node:async_hooks"
import type { Role } from "./auth"

/**
 * Holds the caller's roles only while the MCP route calls the REST handlers
 * in-process, after it has verified the access token. MCP tokens are therefore
 * never accepted by `/api/*`, `/admin` or Server Actions directly.
 */
export const mcpCaller = new AsyncLocalStorage<Role[]>()
