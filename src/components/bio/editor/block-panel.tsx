import { ArrowLeft, CopyPlus, Trash2, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { BioPagePutInput } from "@/lib/bio-contract"
import { BIO_BENTO_SIZES } from "@/lib/validations"
import { resolveBioTheme } from "../bio-presentation"
import { Destination } from "./destination"
import {
  BlockGlyph,
  Choice,
  ColorField,
  Field,
  Group,
  IconField,
  ImageField,
  More,
  SwitchField,
} from "./fields"
import { type Block, blockProblem } from "./model"

export const blockNames: Record<Block["block_type"], string> = {
  link: "Link",
  social: "Icon under your name",
  section: "Heading",
  text: "Text",
  copy: "Copy text",
  image: "Image",
}

const sizeNames: Record<Block["bento_size"], string> = {
  "1x1": "Small",
  "2x1": "Wide",
  "1x2": "Tall",
  "2x2": "Large",
  "4x1": "Full",
}

function SizeArt({ size }: { size: string }) {
  const [columns, rows] = size.split("x").map(Number)
  return (
    <span aria-hidden="true" className="grid grid-cols-4 gap-0.5">
      {Array.from({ length: 8 }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed drawing
          key={i}
          className={
            i % 4 < columns && Math.floor(i / 4) < rows
              ? "size-1.5 rounded-[2px] bg-foreground"
              : "size-1.5 rounded-[2px] bg-foreground/20"
          }
        />
      ))}
    </span>
  )
}

/** `datetime-local` works in local time without a zone; we store UTC. */
function toLocal(value: Block["starts_at"]) {
  if (!value) return ""
  const date = new Date(value)
  return new Date(+date - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16)
}

export function BlockPanel({
  block,
  page,
  readUrls,
  writeUrls,
  update,
  close,
  duplicate,
  remove,
}: {
  block: Block
  page: BioPagePutInput
  readUrls: boolean
  writeUrls: boolean
  update: (change: Partial<Block>, tag?: string) => void
  close: () => void
  duplicate: () => void
  remove: () => void
}) {
  const type = block.block_type
  const problem = blockProblem(block)
  const isCard = type !== "section" && type !== "social"
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="sm" onClick={close}>
          <ArrowLeft /> Back
        </Button>
        <h2 className="flex-1 truncate text-center text-sm font-semibold">
          {blockNames[type]}
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Duplicate block"
          title="Duplicate"
          disabled={block.opaque}
          onClick={duplicate}
        >
          <CopyPlus />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Delete block"
          title="Delete"
          onClick={remove}
        >
          <Trash2 />
        </Button>
      </div>

      {problem && (
        <p className="flex items-center gap-2 rounded-md bg-amber-500/15 px-3 py-2 text-sm text-amber-200">
          <TriangleAlert className="size-4 shrink-0" /> {problem}
        </p>
      )}

      <Group title="Content">
        {(type === "link" || type === "social") && (
          <>
            <Destination
              block={block}
              readUrls={readUrls}
              writeUrls={writeUrls}
              onChange={update}
            />
            <Choice
              label="Show as"
              value={type}
              options={[
                { value: "link", label: "Card" },
                { value: "social", label: "Icon under your name" },
              ]}
              onChange={(block_type) => update({ block_type })}
            />
          </>
        )}
        {type === "image" && (
          <>
            <ImageField
              label="Image"
              value={block.image_url}
              maxSize={1600}
              onChange={(image_url) => update({ image_url })}
            />
            <Field
              label="Image description"
              hint="For people who cannot see it. Leave empty if it is only decoration."
            >
              {(id) => (
                <Input
                  id={id}
                  maxLength={140}
                  value={block.image_alt ?? ""}
                  onChange={(e) =>
                    update({ image_alt: e.target.value || null }, "image_alt")
                  }
                />
              )}
            </Field>
          </>
        )}
        {type === "copy" && (
          <Field label="Text to copy">
            {(id) => (
              <Input
                id={id}
                maxLength={1000}
                placeholder="A handle, an email, a code…"
                value={block.content ?? ""}
                onChange={(e) =>
                  update({ content: e.target.value || null }, "content")
                }
              />
            )}
          </Field>
        )}
        <Field label="Title" count={[block.title.length, 80]}>
          {(id) => (
            <Input
              id={id}
              maxLength={80}
              value={block.title}
              onChange={(e) => update({ title: e.target.value }, "title")}
            />
          )}
        </Field>
        <Field label="Subtitle" count={[block.subtitle?.length ?? 0, 140]}>
          {(id) => (
            <Input
              id={id}
              maxLength={140}
              value={block.subtitle ?? ""}
              onChange={(e) =>
                update({ subtitle: e.target.value || null }, "subtitle")
              }
            />
          )}
        </Field>
        {type === "text" && (
          <Field label="Text" count={[block.content?.length ?? 0, 1000]}>
            {(id) => (
              <Textarea
                id={id}
                maxLength={1000}
                value={block.content ?? ""}
                onChange={(e) =>
                  update({ content: e.target.value || null }, "content")
                }
              />
            )}
          </Field>
        )}
        {type === "image" && (
          <Destination
            block={block}
            readUrls={readUrls}
            writeUrls={writeUrls}
            optional
            onChange={update}
          />
        )}
      </Group>

      {isCard && (
        <Group title="Look">
          {page.layout_mode === "bento" && (
            <Choice
              label="Size"
              value={block.bento_size}
              options={BIO_BENTO_SIZES.map((value) => ({
                value,
                label: sizeNames[value],
                art: <SizeArt size={value} />,
              }))}
              onChange={(bento_size) => update({ bento_size })}
            />
          )}
          {type !== "image" && (
            <ColorField
              label="Card color"
              value={block.color}
              fallback={
                resolveBioTheme(page.theme_preset, page.accent_color).accent
              }
              resetLabel="Use the theme color"
              onChange={(color) => update({ color }, "color")}
            />
          )}
          <SwitchField
            label="Featured"
            hint={
              type === "image"
                ? "Adds a star."
                : "Adds a star and makes the card stand out."
            }
            checked={block.is_featured}
            onChange={(is_featured) => update({ is_featured })}
          />
        </Group>
      )}

      {type !== "section" && (
        <More
          title="Icon"
          summary={
            block.icon_key ? <BlockGlyph name={block.icon_key} /> : "None"
          }
        >
          <IconField
            value={block.icon_key}
            onChange={(icon_key) => update({ icon_key })}
          />
        </More>
      )}

      <More
        title="Visibility"
        summary={
          !block.is_active
            ? "Hidden"
            : block.starts_at || block.ends_at
              ? "Scheduled"
              : "Always visible"
        }
      >
        <SwitchField
          label="Visible"
          checked={block.is_active}
          onChange={(is_active) => update({ is_active })}
        />
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["starts_at", "Show from"],
              ["ends_at", "Hide after"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={label}>
              {(id) => (
                <Input
                  id={id}
                  type="datetime-local"
                  className="px-2 [color-scheme:dark]"
                  value={toLocal(block[key])}
                  onChange={(e) =>
                    update(
                      {
                        [key]: e.target.value
                          ? new Date(e.target.value).toISOString()
                          : null,
                      },
                      key
                    )
                  }
                />
              )}
            </Field>
          ))}
        </div>
      </More>
    </div>
  )
}
