import { createHash, timingSafeEqual } from "node:crypto"
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
import { NextRequest } from "next/server"
import {
  DELETE as restDelete,
  GET as restGet,
  PATCH as restPatch,
  POST as restPost,
  PUT as restPut,
} from "@/app/api/[...ts-rest]/route"
import { env } from "@/env"
import { internalAdmin } from "@/lib/internal-caller"
import { type ApiCall, createMcpServer } from "@/lib/mcp-server"

const MIN_TOKEN_LENGTH = 32

const rest = {
  DELETE: restDelete,
  GET: restGet,
  PATCH: restPatch,
  POST: restPost,
  PUT: restPut,
}

const digest = (value: string) => createHash("sha256").update(value).digest()

export async function POST(request: NextRequest): Promise<Response> {
  const token = env.MCP_TOKEN
  if (!token || token.length < MIN_TOKEN_LENGTH) {
    return Response.json({ error: "MCP is not enabled" }, { status: 404 })
  }
  const header = request.headers.get("authorization") ?? ""
  if (!timingSafeEqual(digest(header), digest(`Bearer ${token}`))) {
    return Response.json(
      { error: "Authentication required" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } }
    )
  }

  const api: ApiCall = (method, path, body) =>
    internalAdmin.run(true, () =>
      rest[method](
        new NextRequest(new URL(`/api${path}`, request.url), {
          method,
          ...(body === undefined
            ? {}
            : {
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
              }),
        })
      )
    )

  // Stateless: serverless instances share no MCP session.
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  })
  await createMcpServer(api, env.DOMAIN || "vigab.cc").connect(transport)
  return transport.handleRequest(request)
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } })
}

export { methodNotAllowed as DELETE, methodNotAllowed as GET }
