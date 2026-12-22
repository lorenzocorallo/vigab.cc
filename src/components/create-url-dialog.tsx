"use client"

import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { copyToClipboard } from "@/lib/clipboard"
import { URLRecord } from "@/lib/schemas"
import { makeShortUrl } from "@/lib/utils"
import { useDomain } from "./domain-provider"
import { LinkForm, type LinkFormValues } from "./link-form"

interface CreateUrlDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

export function CreateUrlDialog({
  open,
  onOpenChange,
  onSuccess,
}: CreateUrlDialogProps) {
  const domain = useDomain()
  const create = async ({ shortCode, settings, ...values }: LinkFormValues) => {
    const response = await fetch("/api/urls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...values,
        ...settings,
        shortCode: shortCode || undefined,
      }),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      return typeof body?.error === "string"
        ? body.error
        : (body?.bodyErrors?.issues?.[0]?.message ??
            "Failed to create the link")
    }
    const shortUrl = makeShortUrl(domain, URLRecord.parse(body))
    toast.success("Short link created", {
      description: shortUrl,
      action: { label: "Copy", onClick: () => copyToClipboard(shortUrl) },
    })
    onSuccess()
    return null
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New short link</DialogTitle>
          <DialogDescription>
            Only the destination is required.
          </DialogDescription>
        </DialogHeader>
        <LinkForm
          submitLabel="Create"
          submittingLabel="Creating…"
          onSubmit={create}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
