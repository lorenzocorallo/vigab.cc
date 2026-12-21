"use client"

import { ArrowUpToLine, Plus, TriangleAlert, X } from "lucide-react"
import { useId, useState } from "react"
import { env } from "@/env"
import {
  accessChanges,
  accessDraft,
  targetProblem,
} from "@/lib/link-access-draft"
import type { UrlRecord } from "@/lib/schemas"
import {
  destinationSchema,
  type LinkSettingsInput,
  newShortCodeValidator,
  tagSchema,
} from "@/lib/validations"
import { IconButton } from "./icon-button"
import { LinkAccessFields } from "./link-access-fields"
import { LinkPreviewFields, LinkTargetFields } from "./link-sharing-fields"
import { TagChip } from "./tag-chip"
import { Button } from "./ui/button"
import { DialogFooter } from "./ui/dialog"
import { Input } from "./ui/input"
import { Label } from "./ui/label"
import { Switch } from "./ui/switch"
import { UtmFields } from "./utm-fields"

export type LinkFormValues = {
  url: string
  /** Empty when a new link should get a generated code. */
  shortCode: string
  aliases: string[]
  tags: string[]
  /** Only the settings that changed. */
  settings: LinkSettingsInput
}

type Field = "url" | "shortCode" | "alias" | "tag"

function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null
  return (
    <p id={id} role="alert" className="text-xs text-destructive">
      {error}
    </p>
  )
}

/** Input for a short code, with the domain shown as a fixed prefix. */
function CodeInput(props: React.ComponentProps<typeof Input>) {
  return (
    <div className="flex min-w-0 flex-1 items-center rounded-md border bg-input/30 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-aria-invalid:border-destructive">
      <span className="shrink-0 pl-3 font-mono text-sm text-muted-foreground">
        {env.NEXT_PUBLIC_DOMAIN}/
      </span>
      <Input
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        {...props}
        className="border-0 bg-transparent pl-0.5 font-mono shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
    </div>
  )
}

function firstError(result: {
  success: boolean
  error?: { issues: { message: string }[] }
}) {
  return result.error?.issues[0].message
}

/** The fields shared by "create" and "edit"; pass `initial` when editing. */
export function LinkForm({
  initial,
  submitLabel,
  submittingLabel,
  onSubmit,
  onCancel,
}: {
  initial?: UrlRecord
  submitLabel: string
  submittingLabel: string
  /** Resolves to an error message to show, or null once saved. */
  onSubmit: (values: LinkFormValues) => Promise<string | null>
  onCancel: () => void
}) {
  const id = useId()
  const [url, setUrl] = useState(initial?.original_url ?? "")
  const [shortCode, setShortCode] = useState(initial?.short_code ?? "")
  const [aliases, setAliases] = useState(initial?.aliases ?? [])
  const [tags, setTags] = useState(initial?.tags ?? [])
  const [savedAccess] = useState(() => accessDraft(initial))
  const [access, setAccess] = useState(savedAccess)
  const [aliasDraft, setAliasDraft] = useState("")
  const [tagDraft, setTagDraft] = useState("")
  const [keepOldCode, setKeepOldCode] = useState(true)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const changeAccess = (draft: typeof access) => {
    setAccess(draft)
    setFormError(null)
  }
  const setError = (field: Field, error?: string) =>
    setErrors((prev) => ({ ...prev, [field]: error }))
  const fieldProps = (field: Field) => ({
    id: `${id}-${field}`,
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby": errors[field] ? `${id}-${field}-error` : undefined,
  })

  const typed = url.trim()
  // "example.com/page" is a natural thing to paste; make it a real URL.
  const destination =
    typed && !/^[a-z][a-z\d+.-]*:/i.test(typed) ? `https://${typed}` : typed
  const code = shortCode.trim()
  // The original code was typed over, rather than swapped with an alias.
  const renamed =
    initial !== undefined &&
    code !== initial.short_code &&
    !aliases.includes(initial.short_code)
  const finalAliases =
    renamed && keepOldCode ? [...aliases, initial.short_code] : aliases
  const removed = initial
    ? [initial.short_code, ...initial.aliases].filter(
        (item) => item !== code && !finalAliases.includes(item)
      )
    : []

  /** Move what is still typed in the alias field to the list, if valid. */
  const commitAlias = () => {
    const alias = aliasDraft.trim()
    if (!alias) return { aliases: finalAliases }
    const existing = initial?.aliases.includes(alias)
    const error =
      alias === code
        ? "This is already the primary link"
        : finalAliases.includes(alias)
          ? "This alias is already in the list"
          : existing
            ? undefined
            : firstError(newShortCodeValidator.safeParse(alias))
    setError("alias", error)
    if (error) return { error }
    setAliases([...aliases, alias])
    setAliasDraft("")
    return { aliases: [...finalAliases, alias] }
  }

  const commitTag = () => {
    const tagName = tagDraft.trim()
    if (!tagName) return { tags }
    const error = tags.includes(tagName)
      ? "This tag is already in the list"
      : tagName.length > 50
        ? "Tags can be at most 50 characters"
        : firstError(tagSchema.safeParse({ tagName }))
    setError("tag", error)
    if (error) return { error }
    const next = [...tags, tagName]
    setTags(next)
    setTagDraft("")
    return { tags: next }
  }

  const makePrimary = (alias: string) => {
    if (!initial) return
    // Swap with the saved primary, or with the alias that replaced it.
    const demoted = aliases.includes(initial.short_code)
      ? code
      : initial.short_code
    setAliases(aliases.map((item) => (item === alias ? demoted : item)))
    setShortCode(alias)
    setError("shortCode")
    setFormError(null)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submitting) return
    setFormError(null)

    const urlError = destination
      ? firstError(destinationSchema.safeParse(destination))
      : "Enter the address this link should open"
    const codeError =
      code === ""
        ? initial && "The primary link needs a code"
        : aliases.includes(code)
          ? "This is one of the aliases below: use “Make primary” instead"
          : initial && [initial.short_code, ...initial.aliases].includes(code)
            ? undefined
            : firstError(newShortCodeValidator.safeParse(code))
    setError("url", urlError)
    setError("shortCode", codeError)
    const alias = commitAlias()
    const tag = commitTag()
    if (urlError || codeError || !alias.aliases || !tag.tags) return

    setSubmitting(true)
    try {
      setFormError(
        await onSubmit({
          url: destination,
          shortCode: code,
          aliases: alias.aliases,
          tags: tag.tags,
          settings: accessChanges(access, savedAccess),
        })
      )
    } catch {
      setFormError("Something went wrong. Check your connection and retry.")
    } finally {
      setSubmitting(false)
    }
  }

  const addOnEnter = (add: () => void) => (event: React.KeyboardEvent) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return
    event.preventDefault()
    add()
  }

  return (
    <form
      onSubmit={handleSubmit}
      onChange={() => setFormError(null)}
      noValidate
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-url`}>Destination</Label>
        <Input
          {...fieldProps("url")}
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value)
            setError("url")
          }}
          placeholder="https://example.com/page"
        />
        <FieldError id={`${id}-url-error`} error={errors.url} />
        <UtmFields
          url={destination}
          onChange={(value) => {
            setUrl(value)
            setError("url")
          }}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-shortCode`}>
          {initial ? "Primary link" : "Short link"}
        </Label>
        <div className="flex">
          <CodeInput
            {...fieldProps("shortCode")}
            value={shortCode}
            onChange={(e) => {
              setShortCode(e.target.value)
              setError("shortCode")
            }}
            placeholder={initial ? undefined : "random"}
          />
        </div>
        <FieldError id={`${id}-shortCode-error`} error={errors.shortCode} />
        {!initial && (
          <p className="text-xs text-muted-foreground">
            Leave empty to get a random code.
          </p>
        )}
        {renamed && (
          <div className="flex items-center gap-2 text-sm">
            <Switch
              id={`${id}-keep`}
              checked={keepOldCode}
              onCheckedChange={setKeepOldCode}
            />
            <Label htmlFor={`${id}-keep`} className="font-normal">
              <span>
                Keep <span className="font-mono">/{initial.short_code}</span>{" "}
                working as an alias
              </span>
            </Label>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-alias`}>Aliases</Label>
        <p className="text-xs text-muted-foreground">
          Extra short links that open the same destination.
        </p>
        {aliases.length > 0 && (
          <ul className="max-h-44 divide-y overflow-y-auto rounded-md border">
            {aliases.map((alias) => (
              <li
                key={alias}
                className="flex min-w-0 items-center gap-1 py-1 pr-1 pl-3"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-sm">
                  <span className="text-muted-foreground">
                    {env.NEXT_PUBLIC_DOMAIN}/
                  </span>
                  {alias}
                </span>
                {initial && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => makePrimary(alias)}
                    aria-label={`Make /${alias} the primary link`}
                    className="text-xs text-muted-foreground"
                  >
                    <ArrowUpToLine />
                    Make primary
                  </Button>
                )}
                <IconButton
                  label={`Remove /${alias}`}
                  onClick={() => {
                    setAliases(aliases.filter((item) => item !== alias))
                    setFormError(null)
                  }}
                >
                  <X />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <CodeInput
            {...fieldProps("alias")}
            value={aliasDraft}
            onChange={(e) => {
              setAliasDraft(e.target.value)
              setError("alias")
            }}
            onKeyDown={addOnEnter(commitAlias)}
            placeholder="another-name"
          />
          <Button type="button" variant="outline" onClick={commitAlias}>
            <Plus />
            Add
          </Button>
        </div>
        <FieldError id={`${id}-alias-error`} error={errors.alias} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-tag`}>Tags</Label>
        <p className="text-xs text-muted-foreground">
          Labels to organise and filter this list. Visitors never see them.
        </p>
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <TagChip
                key={tag}
                tag={tag}
                onRemove={() => setTags(tags.filter((item) => item !== tag))}
              />
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Input
            {...fieldProps("tag")}
            value={tagDraft}
            onChange={(e) => {
              setTagDraft(e.target.value)
              setError("tag")
            }}
            onKeyDown={addOnEnter(commitTag)}
            placeholder="work"
          />
          <Button type="button" variant="outline" onClick={commitTag}>
            <Plus />
            Add
          </Button>
        </div>
        <FieldError id={`${id}-tag-error`} error={errors.tag} />
      </div>

      <details>
        <summary className="cursor-pointer text-sm font-medium">
          Expiry, click limit and password
        </summary>
        <div className="mt-2">
          <LinkAccessFields
            draft={access}
            link={initial}
            onChange={changeAccess}
          />
        </div>
      </details>
      <details open={savedAccess.targets.length > 0}>
        <summary className="cursor-pointer text-sm font-medium">
          Destinations by country and device
        </summary>
        <div className="mt-2">
          <LinkTargetFields draft={access} onChange={changeAccess} />
        </div>
      </details>
      <details>
        <summary className="cursor-pointer text-sm font-medium">
          Social preview
        </summary>
        <div className="mt-2">
          <LinkPreviewFields draft={access} onChange={changeAccess} />
        </div>
      </details>

      {removed.length > 0 && (
        <p className="flex gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" />
          <span className="min-w-0 break-words">
            Will stop working when you save:{" "}
            <span className="font-mono">
              {removed.map((item) => `/${item}`).join(", ")}
            </span>
          </span>
        </p>
      )}
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={submitting || access.targets.some(targetProblem)}
        >
          {submitting ? submittingLabel : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
