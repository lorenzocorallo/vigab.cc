"use client"

import { useId } from "react"
import { readUtm, UTM_FIELDS, writeUtm } from "@/lib/redirect-url"
import { Input } from "./ui/input"
import { Label } from "./ui/label"

const PLACEHOLDERS = {
  source: "newsletter",
  medium: "email",
  campaign: "spring",
  term: "keyword",
  content: "header-button",
}

/** Edits the utm_* parameters inside a destination URL. */
export function UtmFields({
  url,
  onChange,
}: {
  url: string
  onChange: (url: string) => void
}) {
  const id = useId()
  const values = readUtm(url)
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium">
        UTM parameters
      </summary>
      {values ? (
        <div className="mt-2 grid gap-3 rounded-md border p-3 sm:grid-cols-2">
          {UTM_FIELDS.map((field) => (
            <div key={field} className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}-${field}`} className="capitalize">
                {field}
              </Label>
              <Input
                id={`${id}-${field}`}
                value={values[field]}
                onChange={(e) => onChange(writeUtm(url, field, e.target.value))}
                placeholder={PLACEHOLDERS[field]}
              />
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          Enter the destination URL first.
        </p>
      )}
    </details>
  )
}
