"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Copy, Trash2 } from "lucide-react"
import { useId, useState } from "react"
import { toast } from "sonner"
import { copyToClipboard } from "@/lib/clipboard"
import { contract } from "@/lib/contract"
import { relativeTime } from "@/lib/utils"
import { API_SCOPES, type ApiScope } from "@/lib/validations"
import { request } from "./bio/editor/api"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog"
import { Input } from "./ui/input"
import { Label } from "./ui/label"

const SCOPE_LABELS: Record<ApiScope, string> = {
  "urls:read": "Read links and statistics",
  "urls:write": "Create, change and delete links",
  "bio:read": "Read the bio page",
  "bio:write": "Change the bio page",
}
const EXPIRY = { "30 days": 30, "90 days": 90, "1 year": 365, Never: 0 }

function CreateToken({ onCreated }: { onCreated: (token: string) => void }) {
  const id = useId()
  const [name, setName] = useState("")
  const [scopes, setScopes] = useState<ApiScope[]>(["urls:read"])
  const [days, setDays] = useState(90)
  const create = useMutation({
    mutationFn: async () =>
      contract.createToken.responses[201].parse(
        await request("tokens", "POST", {
          name,
          scopes,
          ...(days && { expires_in_days: days }),
        })
      ),
    onSuccess: ({ token }) => {
      setName("")
      onCreated(token)
    },
    onError: (error) => toast.error(error.message),
  })

  return (
    <form
      className="flex flex-col gap-3 rounded-md border p-3"
      onSubmit={(e) => {
        e.preventDefault()
        create.mutate()
      }}
    >
      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-40 flex-1 flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={80}
            required
            placeholder="Phone shortcut"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-expiry`}>Expires after</Label>
          <select
            id={`${id}-expiry`}
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {Object.entries(EXPIRY).map(([label, value]) => (
              <option key={label} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Permissions</legend>
        {API_SCOPES.map((scope) => (
          <label key={scope} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={scopes.includes(scope)}
              onChange={(e) =>
                setScopes(
                  API_SCOPES.filter((name) =>
                    name === scope ? e.target.checked : scopes.includes(name)
                  )
                )
              }
            />
            {SCOPE_LABELS[scope]}
          </label>
        ))}
      </fieldset>
      <Button
        type="submit"
        className="self-start"
        disabled={!name.trim() || !scopes.length || create.isPending}
      >
        {create.isPending ? "Creating…" : "Create token"}
      </Button>
    </form>
  )
}

/** Create and revoke tokens for the REST API. */
export function ApiTokensDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const client = useQueryClient()
  const [created, setCreated] = useState<string | null>(null)
  const tokens = useQuery({
    queryKey: ["api-tokens"],
    enabled: open,
    queryFn: async () =>
      contract.listTokens.responses[200].parse(await request("tokens")),
  })
  const refresh = () => client.invalidateQueries({ queryKey: ["api-tokens"] })
  const revoke = useMutation({
    mutationFn: (id: number) => request(`tokens/${id}`, "DELETE"),
    onSuccess: refresh,
    onError: (error) => toast.error(error.message),
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setCreated(null)
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>API tokens</DialogTitle>
          <DialogDescription>
            Let scripts and shortcuts use the API with the header{" "}
            <code>Authorization: Bearer &lt;token&gt;</code>.
          </DialogDescription>
        </DialogHeader>

        {created && (
          <div className="flex flex-col gap-2 rounded-md border border-primary p-3">
            <p className="text-sm font-medium" aria-live="polite">
              Copy the token now. It will not be shown again.
            </p>
            <div className="flex gap-2">
              <Input
                readOnly
                aria-label="New token"
                className="font-mono text-xs"
                value={created}
                onFocus={(e) => e.target.select()}
              />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copy token"
                onClick={() => copyToClipboard(created)}
              >
                <Copy />
              </Button>
            </div>
          </div>
        )}
        <CreateToken
          onCreated={(token) => {
            setCreated(token)
            void refresh()
          }}
        />

        {tokens.error && (
          <p className="text-sm text-destructive">{tokens.error.message}</p>
        )}
        {tokens.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">No tokens yet.</p>
        )}
        <ul className="flex flex-col gap-2">
          {tokens.data?.map((token) => {
            const expired = token.expires_at && token.expires_at <= new Date()
            return (
              <li
                key={token.id}
                className="flex items-center gap-3 rounded-md border p-3"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <p className="truncate text-sm font-medium">
                    {token.name}{" "}
                    <span className="font-mono text-xs text-muted-foreground">
                      …{token.hint}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {token.scopes.map((scope) => (
                      <Badge key={scope} variant="secondary">
                        {scope}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {token.last_used_at
                      ? `Last used ${relativeTime(token.last_used_at)}`
                      : "Never used"}
                    {" · "}
                    {token.expires_at
                      ? `${expired ? "Expired" : "Expires"} ${token.expires_at.toLocaleDateString()}`
                      : "Does not expire"}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Revoke ${token.name}`}
                  title="Revoke"
                  disabled={revoke.isPending}
                  onClick={() => {
                    if (
                      confirm(
                        `Revoke "${token.name}"? Whatever uses it stops working.`
                      )
                    )
                      revoke.mutate(token.id)
                  }}
                >
                  <Trash2 className="stroke-destructive" />
                </Button>
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
