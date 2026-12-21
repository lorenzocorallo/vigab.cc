"use client"

import { ArrowUp, ImagePlus, Loader2, Plus, X } from "lucide-react"
import { useId, useState } from "react"
import { toast } from "sonner"
import { env } from "@/env"
import {
  type LinkSettingsDraft,
  type TargetDraft,
  targetProblem,
} from "@/lib/link-access-draft"
import { TARGET_DEVICES } from "@/lib/validations"
import { uploadImage } from "./bio/editor/api"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { Label } from "./ui/label"
import { Textarea } from "./ui/textarea"
import { Toggle } from "./ui/toggle"

type Props = {
  draft: LinkSettingsDraft
  onChange: (draft: LinkSettingsDraft) => void
}

/** Title, description and image shown when the link is shared. */
export function LinkPreviewFields({ draft, onChange }: Props) {
  const id = useId()
  const [uploading, setUploading] = useState(false)
  const set = (patch: Partial<LinkSettingsDraft>) =>
    onChange({ ...draft, ...patch })
  const upload = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      // Not every chat can read WebP.
      set({ ogImage: await uploadImage(file, 1200, "image/jpeg") })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed")
    } finally {
      setUploading(false)
    }
  }
  const hasCard = draft.ogTitle || draft.ogDescription || draft.ogImage

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3">
      <p className="text-xs text-muted-foreground">
        What chats and social networks show for this link. Leave everything
        empty to use the card of the destination.
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-title`}>Title</Label>
        <Input
          id={`${id}-title`}
          value={draft.ogTitle}
          maxLength={200}
          onChange={(e) => set({ ogTitle: e.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-description`}>Description</Label>
        <Textarea
          id={`${id}-description`}
          value={draft.ogDescription}
          maxLength={300}
          onChange={(e) => set({ ogDescription: e.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-image`}>Image address</Label>
        <div className="flex gap-2">
          <Input
            id={`${id}-image`}
            value={draft.ogImage}
            placeholder="https://… (1200 × 630 works best)"
            onChange={(e) => set({ ogImage: e.target.value })}
          />
          <Button
            asChild
            variant="outline"
            className="focus-within:ring-[3px] focus-within:ring-ring/50"
          >
            <label>
              {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
              Upload
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={uploading}
                onChange={(e) => {
                  void upload(e.target.files?.[0])
                  e.target.value = ""
                }}
              />
            </label>
          </Button>
        </div>
      </div>
      {hasCard && (
        <div className="overflow-hidden rounded-md border bg-muted/40 text-sm">
          {draft.ogImage && (
            // biome-ignore lint/performance/noImgElement: any host is allowed here
            <img
              src={draft.ogImage}
              alt=""
              referrerPolicy="no-referrer"
              className="aspect-[1200/630] w-full object-cover"
            />
          )}
          <div className="p-3">
            <p className="text-xs text-muted-foreground">
              {env.NEXT_PUBLIC_DOMAIN}
            </p>
            <p className="font-medium break-words">
              {draft.ogTitle || env.NEXT_PUBLIC_DOMAIN}
            </p>
            <p className="text-muted-foreground break-words">
              {draft.ogDescription}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

/** Other destinations for some countries or devices. */
export function LinkTargetFields({ draft, onChange }: Props) {
  const id = useId()
  const { targets } = draft
  const update = (next: TargetDraft[]) => onChange({ ...draft, targets: next })
  const patch = (key: string, values: Partial<TargetDraft>) =>
    update(targets.map((t) => (t.key === key ? { ...t, ...values } : t)))

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3">
      <p className="text-xs text-muted-foreground">
        Send some visitors elsewhere. Rules are checked from top to bottom;
        everyone else goes to the normal destination.
      </p>
      {targets.map((target, index) => {
        const problem = targetProblem(target)
        return (
          <fieldset
            key={target.key}
            className="flex flex-col gap-2 rounded-md border p-3"
          >
            <legend className="sr-only">Rule {index + 1}</legend>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label={`Countries of rule ${index + 1}`}
                placeholder="Any country, or IT, CH…"
                className="min-w-32 flex-1 uppercase placeholder:normal-case"
                value={target.countries}
                onChange={(e) =>
                  patch(target.key, { countries: e.target.value })
                }
              />
              {TARGET_DEVICES.map((device) => (
                <Toggle
                  key={device}
                  size="sm"
                  variant="outline"
                  pressed={target.devices.includes(device)}
                  onPressedChange={(pressed) =>
                    patch(target.key, {
                      devices: TARGET_DEVICES.filter((name) =>
                        name === device
                          ? pressed
                          : target.devices.includes(name)
                      ),
                    })
                  }
                >
                  {device}
                </Toggle>
              ))}
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Move rule ${index + 1} up`}
                disabled={index === 0}
                onClick={() => {
                  const next = [...targets]
                  next.splice(index - 1, 0, ...next.splice(index, 1))
                  update(next)
                }}
              >
                <ArrowUp />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={`Remove rule ${index + 1}`}
                onClick={() =>
                  update(targets.filter((t) => t.key !== target.key))
                }
              >
                <X />
              </Button>
            </div>
            <Input
              aria-label={`Destination of rule ${index + 1}`}
              aria-describedby={problem ? `${id}-${target.key}` : undefined}
              type="url"
              placeholder="https://…"
              value={target.url}
              onChange={(e) => patch(target.key, { url: e.target.value })}
            />
            {problem && (
              <p
                id={`${id}-${target.key}`}
                className="text-xs text-muted-foreground"
              >
                {problem}
              </p>
            )}
          </fieldset>
        )
      })}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        disabled={targets.length >= 20}
        onClick={() =>
          update([
            ...targets,
            { key: crypto.randomUUID(), countries: "", devices: [], url: "" },
          ])
        }
      >
        <Plus /> Add rule
      </Button>
    </div>
  )
}
