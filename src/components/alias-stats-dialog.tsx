"use client"

import { Copy, Pointer, QrCode } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { getAliasStatsDirect } from "@/lib/actions"
import { copyToClipboard } from "@/lib/clipboard"
import type { AliasStatsResult, UrlRecord } from "@/lib/schemas"
import { displayUrl, makeAliasUrl, relativeTime } from "@/lib/utils"
import { IconButton } from "./icon-button"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog"

interface AliasStatsDialogProps {
  open: boolean
  url?: UrlRecord
  canWrite?: boolean
  onClose: () => void
  onManageAliases: (url: UrlRecord) => void
  onQrCode: (url: UrlRecord, aliasCode?: string) => void
}

function ClickRow({
  code,
  clicks,
  lastClick,
  onQr,
  isPrimary,
}: {
  code: string
  clicks: number
  /** Omitted when it is not known. */
  lastClick?: Date | null
  onQr: () => void
  isPrimary?: boolean
}) {
  const href = makeAliasUrl(code)
  return (
    <li className="flex items-center gap-1 py-2 pr-1 pl-3">
      <div className="mr-2 flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            title={href}
            className="truncate font-mono text-sm text-blue-400 hover:underline"
          >
            /{code}
          </a>
          {isPrimary && <Badge variant="secondary">Primary</Badge>}
        </span>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Pointer className="size-3" />
          {clicks} {clicks === 1 ? "click" : "clicks"}
          {clicks > 0 && lastClick && ` · last ${relativeTime(lastClick)}`}
        </span>
      </div>
      <IconButton label={`Copy /${code}`} onClick={() => copyToClipboard(href)}>
        <Copy />
      </IconButton>
      <IconButton label={`QR code for /${code}`} onClick={onQr}>
        <QrCode />
      </IconButton>
    </li>
  )
}

export function AliasStatsDialog({
  open,
  url,
  canWrite = true,
  onClose,
  onManageAliases,
  onQrCode,
}: AliasStatsDialogProps) {
  const [data, setData] = useState<AliasStatsResult | null>(null)
  const [loading, setLoading] = useState(false)

  const urlId = url?.id
  useEffect(() => {
    if (!open || urlId === undefined) return
    let cancelled = false
    setLoading(true)
    setData(null)
    getAliasStatsDirect(urlId)
      .then((result) => {
        if (cancelled) return
        setData(result)
      })
      .catch(() => {
        if (!cancelled) toast.error("Failed to load the aliases")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, urlId])

  if (!url) return null

  const totalClicks = data?.urlClickCount ?? url.click_count
  const aliasClicks =
    data?.aliases.reduce((sum, alias) => sum + alias.click_count, 0) ?? 0
  // Only the link-wide last click is stored. It belongs to the primary code
  // when it is more recent than the last click of every alias.
  const lastClick = data?.urlLastClickedAt
  const primaryLastClick =
    lastClick &&
    data.aliases.every(
      (alias) => !alias.last_clicked_at || alias.last_clicked_at < lastClick
    )
      ? lastClick
      : null

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Links to this destination</DialogTitle>
          <DialogDescription className="break-all">
            {displayUrl(url.original_url)}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Loading…
          </p>
        ) : (
          data && (
            <>
              <ul className="divide-y rounded-md border">
                <ClickRow
                  code={url.short_code}
                  clicks={Math.max(0, totalClicks - aliasClicks)}
                  lastClick={primaryLastClick}
                  onQr={() => onQrCode(url)}
                  isPrimary
                />
                {data.aliases.map((alias) => (
                  <ClickRow
                    key={alias.alias_code}
                    code={alias.alias_code}
                    clicks={alias.click_count}
                    lastClick={alias.last_clicked_at}
                    onQr={() => onQrCode(url, alias.alias_code)}
                  />
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                Total: {totalClicks}. Clicks from deleted aliases count towards
                the primary link.
              </p>
            </>
          )
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {canWrite && (
            <Button onClick={() => onManageAliases(url)}>Edit aliases</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
