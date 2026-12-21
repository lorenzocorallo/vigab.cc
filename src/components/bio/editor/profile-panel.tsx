import { ArrowLeft, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { BioPagePutInput } from "@/lib/bio-contract"
import { Field, Group, ImageField, More, SwitchField } from "./fields"
import { Order } from "./order"

const emptyVcard = { email: "", phone: "", organization: "", title: "" }
const vcardFields = [
  ["email", "Email", 140],
  ["phone", "Phone", 40],
  ["organization", "Organization", 100],
  ["title", "Job title", 100],
] as const

const languages: Record<string, string> = {
  it: "Italiano",
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
}

export function ProfilePanel({
  page,
  update,
  close,
  addIcon,
  ...icons
}: Omit<React.ComponentProps<typeof Order>, "counts"> & {
  page: BioPagePutInput
  update: (change: Partial<BioPagePutInput>, tag?: string) => void
  close: () => void
  addIcon: () => void
}) {
  const sharing = [page.style.share && "Share button", page.vcard && "Contact"]
    .filter(Boolean)
    .join(", ")
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="sm" onClick={close}>
          <ArrowLeft /> Back
        </Button>
        {/* As wide as the button, so the title sits in the middle. */}
        <h2 className="flex-1 pr-20 text-center text-sm font-semibold">
          Profile
        </h2>
      </div>
      <Group title="About you">
        <ImageField
          label="Photo"
          value={page.avatar_url}
          maxSize={1400}
          round
          onChange={(avatar_url) => update({ avatar_url })}
        />
        <Field label="Name" count={[page.display_name.length, 100]}>
          {(id) => (
            <Input
              id={id}
              maxLength={100}
              value={page.display_name}
              onChange={(e) =>
                update({ display_name: e.target.value }, "display_name")
              }
            />
          )}
        </Field>
        <Field label="Bio" count={[page.bio.length, 500]}>
          {(id) => (
            <Textarea
              id={id}
              maxLength={500}
              value={page.bio}
              onChange={(e) => update({ bio: e.target.value }, "bio")}
            />
          )}
        </Field>
        <Field
          label="Badge"
          hint="A short label above your name, like “Open to work”."
        >
          {(id) => (
            <Input
              id={id}
              maxLength={80}
              value={page.badge_text ?? ""}
              onChange={(e) =>
                update({ badge_text: e.target.value || null }, "badge_text")
              }
            />
          )}
        </Field>
      </Group>
      <Group title="Icons under your name">
        {icons.blocks.length > 0 && <Order {...icons} />}
        <Button type="button" variant="outline" size="sm" onClick={addIcon}>
          <Plus /> Add an icon
        </Button>
      </Group>
      <More title="Sharing" summary={sharing || "Off"}>
        <SwitchField
          label="Share button"
          hint="Shows a QR code of the page and copies its address."
          checked={page.style.share}
          onChange={(share) => update({ style: { ...page.style, share } })}
        />
        <SwitchField
          label="Save contact button"
          hint="Visitors can download these details. Everything here is public."
          checked={page.vcard !== null}
          onChange={(on) => update({ vcard: on ? emptyVcard : null })}
        />
        {page.vcard &&
          vcardFields.map(([key, label, max]) => (
            <Field key={key} label={label}>
              {(id) => (
                <Input
                  id={id}
                  maxLength={max}
                  value={page.vcard?.[key] ?? ""}
                  onChange={(e) =>
                    update(
                      {
                        vcard: {
                          ...emptyVcard,
                          ...page.vcard,
                          [key]: e.target.value,
                        },
                      },
                      `vcard.${key}`
                    )
                  }
                />
              )}
            </Field>
          ))}
      </More>
      <More title="More" summary={languages[page.lang] ?? page.lang}>
        {page.avatar_url && (
          <Field
            label="Photo description"
            hint="For people who cannot see it. Leave empty if it is only decoration."
          >
            {(id) => (
              <Input
                id={id}
                maxLength={140}
                value={page.avatar_alt}
                onChange={(e) =>
                  update({ avatar_alt: e.target.value }, "avatar_alt")
                }
              />
            )}
          </Field>
        )}
        <Field label="Page language">
          {(id) => (
            <Select
              value={page.lang}
              onValueChange={(lang) => update({ lang })}
            >
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[...new Set([...Object.keys(languages), page.lang])].map(
                  (lang) => (
                    <SelectItem key={lang} value={lang}>
                      {languages[lang] ?? lang}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>
          )}
        </Field>
      </More>
    </div>
  )
}
