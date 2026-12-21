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
import { Choice, Field, Group, ImageField } from "./fields"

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
}: {
  page: BioPagePutInput
  update: (change: Partial<BioPagePutInput>, tag?: string) => void
}) {
  return (
    <div className="space-y-5">
      <Group title="About you">
        <ImageField
          label="Photo"
          value={page.avatar_url}
          maxSize={512}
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
      <Group title="Details">
        {page.avatar_url && (
          <>
            <Choice
              label="Photo shape"
              value={page.style.avatar_shape}
              options={[
                { value: "squircle", label: "Rounded" },
                { value: "circle", label: "Circle" },
                { value: "square", label: "Square" },
              ]}
              onChange={(avatar_shape) =>
                update({ style: { ...page.style, avatar_shape } })
              }
            />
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
          </>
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
      </Group>
    </div>
  )
}
