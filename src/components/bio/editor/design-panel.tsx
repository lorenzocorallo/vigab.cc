import { RotateCcw, Shuffle } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { BioPagePutInput } from "@/lib/bio-contract"
import { BIO_THEMES, type BioStyle, bioStyleSchema } from "@/lib/validations"
import { BIO_THEME_DETAILS, resolveBioTheme } from "../bio-presentation"
import { Choice, ColorField, Group, SwitchField } from "./fields"

const lookOptions = {
  background: [
    ["auto", "Theme"],
    ["plain", "Plain"],
    ["glow", "Glow"],
    ["aurora", "Aurora"],
    ["dots", "Dots"],
    ["grid", "Grid"],
  ],
  cards: [
    ["auto", "Theme"],
    ["solid", "Solid"],
    ["flat", "Flat"],
    ["outline", "Outline"],
    ["glass", "Glass"],
    ["pop", "Pop"],
  ],
  corners: [
    ["auto", "Theme"],
    ["sharp", "Sharp"],
    ["soft", "Soft"],
    ["round", "Round"],
    ["extra", "Extra"],
  ],
  font: [
    ["auto", "Theme"],
    ["system", "System"],
    ["grotesk", "Grotesk"],
    ["rounded", "Rounded"],
    ["serif", "Serif"],
    ["display", "Display"],
    ["mono", "Mono"],
  ],
} as const satisfies Partial<{
  [K in keyof BioStyle]: readonly (readonly [BioStyle[K], string])[]
}>

type LookKey = keyof typeof lookOptions
const lookLabels: Record<LookKey, string> = {
  background: "Background pattern",
  cards: "Card style",
  corners: "Corners",
  font: "Font",
}
const lookKeys = Object.keys(lookLabels) as LookKey[]

/** Back to what the theme itself chooses. */
const themeLook = {
  base_color: null,
  background: "auto",
  cards: "auto",
  corners: "auto",
  font: "auto",
} as const satisfies Partial<BioStyle>

function random<T>(items: readonly T[]) {
  return items[Math.floor(Math.random() * items.length)]
}

function ThemeArt({ name }: { name: (typeof BIO_THEMES)[number] }) {
  const theme = BIO_THEME_DETAILS[name]
  const bar = { background: theme.surface, borderColor: theme.border }
  return (
    <span
      aria-hidden="true"
      className="grid h-16 w-full content-center justify-items-center gap-1 rounded"
      style={{ background: theme.background }}
    >
      <span
        className="size-4 rounded-full"
        style={{ background: theme.accent }}
      />
      <span
        className="h-1 w-8 rounded-full"
        style={{ background: theme.text }}
      />
      <span className="mt-0.5 flex gap-1">
        <span className="h-3.5 w-5 rounded-[3px] border" style={bar} />
        <span className="h-3.5 w-7 rounded-[3px] border" style={bar} />
      </span>
    </span>
  )
}

export function DesignPanel({
  page,
  update,
}: {
  page: BioPagePutInput
  update: (change: Partial<BioPagePutInput>, tag?: string) => void
}) {
  const { style } = page
  const setStyle = (change: Partial<BioStyle>, tag?: string) =>
    update({ style: { ...style, ...change } }, tag)
  const customized =
    page.accent_color !== null ||
    Object.entries(themeLook).some(
      ([key, value]) => style[key as keyof typeof themeLook] !== value
    )

  const shuffle = () =>
    update({
      theme_preset: random(
        BIO_THEMES.filter((name) => name !== page.theme_preset)
      ),
      accent_color: null,
      style: bioStyleSchema.parse({
        ...style,
        ...themeLook,
        ...Object.fromEntries(
          lookKeys.map((key) => [
            key,
            random<readonly [string, string]>(lookOptions[key])[0],
          ])
        ),
      }),
    })

  return (
    <div className="space-y-5">
      <Group title="Theme">
        <Choice
          label="Start from a look, then change anything below"
          value={page.theme_preset}
          columns={4}
          options={BIO_THEMES.map((value) => ({
            value,
            label: BIO_THEME_DETAILS[value].label,
            art: <ThemeArt name={value} />,
          }))}
          onChange={(theme_preset) =>
            update({
              theme_preset,
              accent_color: null,
              style: { ...style, ...themeLook },
            })
          }
        />
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={shuffle}>
            <Shuffle /> Surprise me
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!customized}
            onClick={() =>
              update({ accent_color: null, style: { ...style, ...themeLook } })
            }
          >
            <RotateCcw /> Reset to theme
          </Button>
        </div>
      </Group>

      <Group title="Layout">
        <Choice
          label="Blocks"
          value={page.layout_mode}
          options={[
            { value: "bento", label: "Bento grid" },
            { value: "list", label: "List" },
          ]}
          onChange={(layout_mode) => update({ layout_mode })}
        />
        {page.layout_mode === "bento" && (
          <Choice
            label="Profile on large screens"
            value={style.profile}
            options={[
              { value: "side", label: "On the side" },
              { value: "top", label: "On top" },
            ]}
            onChange={(profile) => setStyle({ profile })}
          />
        )}
        <Choice
          label="Profile links"
          value={style.socials}
          options={[
            { value: "labels", label: "Icon and name" },
            { value: "icons", label: "Icon only" },
          ]}
          onChange={(socials) => setStyle({ socials })}
        />
      </Group>

      <Group title="Colors">
        <ColorField
          label="Accent"
          value={page.accent_color}
          fallback={resolveBioTheme(page.theme_preset, null).accent}
          resetLabel="Use the theme accent"
          onChange={(accent_color) => update({ accent_color }, "accent_color")}
        />
        <ColorField
          label="Background"
          hint="Text and cards adapt so they stay readable."
          value={style.base_color}
          fallback={BIO_THEME_DETAILS[page.theme_preset].background}
          resetLabel="Use the theme background"
          onChange={(base_color) => setStyle({ base_color }, "base_color")}
        />
      </Group>

      <Group title="Details">
        {lookKeys.map((key) => (
          <Choice<string>
            key={key}
            label={lookLabels[key]}
            value={style[key]}
            columns={key === "corners" ? 5 : key === "font" ? 4 : 3}
            options={lookOptions[key].map(([value, label]) => ({
              value,
              label,
            }))}
            onChange={(value) =>
              update({
                style: bioStyleSchema.parse({ ...style, [key]: value }),
              })
            }
          />
        ))}
        <SwitchField
          label="Animations"
          hint="Always off for visitors who prefer less motion."
          checked={style.motion}
          onChange={(motion) => setStyle({ motion })}
        />
      </Group>
    </div>
  )
}
