"use client"

import { useState } from "react"
import { ImportResult } from "@/lib/schemas"
import { Button } from "./ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog"
import { Input } from "./ui/input"
import { Label } from "./ui/label"

export function ImportLinksDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: () => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  const reset = (next: File | null) => {
    setFile(next)
    setError(null)
    setResult(null)
  }

  const submit = async () => {
    if (!file) return
    setPending(true)
    setError(null)
    try {
      const response = await fetch("/api/import/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv: await file.text() }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok)
        throw new Error(body?.error ?? "The file could not be imported.")
      const imported = ImportResult.parse(body)
      setResult(imported)
      if (imported.created.length) onImported()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed")
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset(null)
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import links from CSV</DialogTitle>
          <DialogDescription>
            The first row names the columns. Only <code>url</code> is required;{" "}
            <code>short_code</code>, <code>aliases</code>, <code>tags</code>,{" "}
            <code>active_from</code>, <code>expires_at</code>,{" "}
            <code>fallback_url</code>, <code>max_clicks</code>,{" "}
            <code>password</code>, <code>og_title</code>,{" "}
            <code>og_description</code>, <code>og_image</code> and{" "}
            <code>targets</code> are optional. Separate several aliases or tags
            with <code>|</code>. Up to 500 links.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="import-file">CSV file</Label>
          <Input
            id="import-file"
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => reset(e.target.files?.[0] ?? null)}
          />
        </div>
        <div aria-live="polite" className="flex flex-col gap-2 text-sm">
          {error && <p className="text-destructive">{error}</p>}
          {result && (
            <>
              <p>
                {result.created.length} created, {result.errors.length} skipped.
              </p>
              {result.errors.length > 0 && (
                <ul className="max-h-48 overflow-y-auto rounded-md border p-3 text-muted-foreground">
                  {result.errors.map(({ line, error }) => (
                    <li key={line}>
                      Line {line}: {error}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {result ? "Close" : "Cancel"}
          </Button>
          <Button onClick={submit} disabled={!file || pending || !!result}>
            {pending ? "Importing…" : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
