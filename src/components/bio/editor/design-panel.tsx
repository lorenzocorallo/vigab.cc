import { ImagePlus, RotateCcw, Shuffle } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { BioPagePutInput } from "@/lib/bio-contract"
import { BIO_THEMES, type BioStyle, bioStyleSchema } from "@/lib/validations"
import {
  BIO_LOOK_KEYS,
  BIO_THEME_DETAILS,
  type BioLookKey,
  resolveBioTheme,
} from "../bio-presentation"
import { Choice, ColorField, SwitchField } from "./fields"
import { MiniPage } from "./mini-page"
import type { Block } from "./model"

const lookOptions = {
  header: [
    ["classic", "Classic"],
    ["hero", "Big photo"],
    ["poster", "Big name"],
  ],
  background: [
    ["plain", "Plain"],
    ["glow", "Glow"],
    ["aurora", "Aurora"],
    ["mesh", "Gradient"],
    ["photo", "Blurred photo"],
    ["horizon", "Horizon"],
    ["dots", "Dots"],
    ["grid", "Grid"],
  ],
  cards: [
    ["solid", "Solid"],
    ["fill", "Color"],
    ["flat", "Flat"],
    ["outline", "Outline"],
    ["glass", "Glass"],
    ["neon", "Neon"],
    ["pop", "Pop"],
  ],
  corners: [
    ["sharp", "Sharp"],
    ["soft", "Soft"],
    ["round", "Round"],
    ["extra", "Extra"],
  ],
  font: [
    ["system", "System"],
    ["grotesk", "Grotesk"],
    ["rounded", "Rounded"],
    ["display", "Display"],
    ["wide", "Wide"],
    ["condensed", "Condensed"],
    ["serif", "Serif"],
    ["elegant", "Elegant"],
    ["mono", "Mono"],
  ],
} as const satisfies {
  [K in BioLookKey]: readonly (readonly [
    Exclude<BioStyle[K], "auto">,
    string,
  ])[]
}

/** Back to what the theme itself chooses. */
const themeLook = {
  base_color: null,
  header: "auto",
  background: "auto",
  cards: "auto",
  corners: "auto",
  font: "auto",
} as const satisfies Partial<BioStyle>

const cornerSizes = { sharp: 0, soft: 6, round: 12, extra: 20 }

const sections = [
  ["theme", "Theme"],
  ["header", "Header"],
  ["background", "Background"],
  ["cards", "Cards"],
  ["font", "Text"],
] as const

function random<T>(items: readonly T[]) {
  return items[Math.floor(Math.random() * items.length)]
}

export function DesignPanel({
  page,
  blocks,
  disabled,
  update,
  addPhoto,
}: {
  page: BioPagePutInput
  blocks: Block[]
  disabled: boolean
  update: (change: Partial<BioPagePutInput>, tag?: string) => void
  addPhoto: () => void
}) {
  const { style } = page
  const theme = BIO_THEME_DETAILS[page.theme_preset]
  const [showcase, setShowcase] = useState(!!theme.showcase)

  const setStyle = (change: Partial<BioStyle>, tag?: string) =>
    update({ style: { ...style, ...change } }, tag)
  const current = (key: BioLookKey) =>
    style[key] === "auto" ? theme.look[key] : style[key]
  // Picking what the theme already does keeps following the theme.
  const withLook = (key: BioLookKey, value: string) =>
    bioStyleSchema.parse({
      ...style,
      [key]: value === theme.look[key] ? "auto" : value,
    })
  const customized =
    page.accent_color !== null ||
    Object.entries(themeLook).some(
      ([key, value]) => style[key as keyof typeof themeLook] !== value
    )

  const shuffle = () => {
    const theme_preset = random(
      BIO_THEMES.filter((name) => name !== page.theme_preset)
    )
    setShowcase(!!BIO_THEME_DETAILS[theme_preset].showcase)
    update({
      theme_preset,
      accent_color: null,
      style: bioStyleSchema.parse({
        ...style,
        ...themeLook,
        ...Object.fromEntries(
          BIO_LOOK_KEYS.map((key) => [
            key,
            random<readonly [string, string]>(lookOptions[key])[0],
          ])
        ),
      }),
    })
  }

  const look = (
    key: BioLookKey,
    label: string,
    columns: number,
    art: (value: string) => React.ReactNode
  ) => (
    <Choice<string>
      label={label}
      value={current(key)}
      columns={columns}
      options={lookOptions[key]
        .filter(
          ([value]) =>
            value !== "photo" || page.avatar_url || current(key) === value
        )
        .map(([value, name]) => ({ value, label: name, art: art(value) }))}
      onChange={(value) => update({ style: withLook(key, value) })}
    />
  )
  const mini = (
    key: BioLookKey,
    value: string,
    only?: "header" | "cards",
    height?: number
  ) => (
    <MiniPage
      page={{
        ...page,
        // A big photo would hide the background being chosen.
        style: {
          ...withLook(key, value),
          ...(key === "background" && { header: "classic" }),
        },
      }}
      blocks={blocks}
      only={only}
      height={height}
    />
  )
  const needsPhoto = !page.avatar_url &&
    (current("header") === "hero" || current("background") === "photo") && (
      <p className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-200">
        This look needs your photo. Until then the page shows your name in
        large.{" "}
        <button
          type="button"
          className="font-medium underline underline-offset-2"
          onClick={addPhoto}
        >
          Add a photo
        </button>
      </p>
    )

  return (
    <Tabs defaultValue="theme" className="gap-4">
      <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-none border-b bg-transparent p-0 pb-2">
        {sections.map(([value, label]) => (
          <TabsTrigger
            key={value}
            value={value}
            className="h-8 rounded-full px-3 data-[state=active]:bg-muted dark:data-[state=active]:bg-muted"
          >
            {label}
          </TabsTrigger>
        ))}
      </TabsList>

      <TabsContent value="theme" className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={showcase === value}
              className="rounded-md py-1.5 text-sm text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-background aria-pressed:text-foreground"
              onClick={() => setShowcase(value)}
            >
              {value ? "Showcase" : "Standard"}
            </button>
          ))}
        </div>
        <fieldset disabled={disabled} className="min-w-0 space-y-5">
          {needsPhoto}
          <Choice
            label={
              showcase
                ? "Big photos, big names and moving backgrounds"
                : "Clean looks that suit any page"
            }
            value={page.theme_preset}
            columns={3}
            options={BIO_THEMES.filter(
              (name) => !!BIO_THEME_DETAILS[name].showcase === showcase
            ).map((name) => ({
              value: name,
              label: BIO_THEME_DETAILS[name].label,
              art: (
                <MiniPage
                  page={{
                    ...page,
                    theme_preset: name,
                    accent_color: null,
                    style: { ...style, ...themeLook },
                  }}
                  blocks={blocks}
                  height={190}
                />
              ),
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
                update({
                  accent_color: null,
                  style: { ...style, ...themeLook },
                })
              }
            >
              <RotateCcw /> Reset to theme
            </Button>
          </div>
          <ColorField
            label="Accent color"
            value={page.accent_color}
            fallback={resolveBioTheme(page.theme_preset, null).accent}
            resetLabel="Use the theme accent"
            onChange={(accent_color) =>
              update({ accent_color }, "accent_color")
            }
          />
        </fieldset>
      </TabsContent>

      <TabsContent value="header">
        <fieldset disabled={disabled} className="min-w-0 space-y-5">
          {needsPhoto}
          {look("header", "Style", 3, (value) =>
            value === "hero" && !page.avatar_url ? (
              <span className="grid h-[170px] w-full place-content-center justify-items-center gap-2 rounded-md bg-muted text-muted-foreground">
                <ImagePlus className="size-6" /> Needs a photo
              </span>
            ) : (
              mini("header", value, "header", 170)
            )
          )}
          {page.avatar_url && current("header") !== "hero" && (
            <Choice
              label="Photo shape"
              value={style.avatar_shape}
              options={[
                { value: "squircle", label: "Rounded" },
                { value: "circle", label: "Circle" },
                { value: "square", label: "Square" },
              ]}
              onChange={(avatar_shape) => setStyle({ avatar_shape })}
            />
          )}
          <Choice
            label="Icons under your name"
            value={style.socials}
            options={[
              { value: "icons", label: "Icon only" },
              { value: "labels", label: "Icon and name" },
            ]}
            onChange={(socials) => setStyle({ socials })}
          />
          {page.layout_mode === "bento" && current("header") !== "poster" && (
            <Choice
              label="On large screens"
              value={style.profile}
              options={[
                { value: "side", label: "Next to the cards" },
                { value: "top", label: "Above the cards" },
              ]}
              onChange={(profile) => setStyle({ profile })}
            />
          )}
        </fieldset>
      </TabsContent>

      <TabsContent value="background">
        <fieldset disabled={disabled} className="min-w-0 space-y-5">
          {needsPhoto}
          {look("background", "Style", 3, (value) =>
            mini("background", value, "header", 130)
          )}
          <ColorField
            label="Color"
            hint="Text and cards adapt so they stay readable."
            value={style.base_color}
            fallback={theme.background}
            resetLabel="Use the theme background"
            onChange={(base_color) => setStyle({ base_color }, "base_color")}
          />
          <SwitchField
            label="Animations"
            hint="Always off for visitors who prefer less motion."
            checked={style.motion}
            onChange={(motion) => setStyle({ motion })}
          />
        </fieldset>
      </TabsContent>

      <TabsContent value="cards">
        <fieldset disabled={disabled} className="min-w-0 space-y-5">
          <Choice
            label="Layout"
            value={page.layout_mode}
            options={(["bento", "list"] as const).map((value) => ({
              value,
              label: value === "bento" ? "Grid" : "List",
              art: (
                <MiniPage
                  page={{ ...page, layout_mode: value }}
                  blocks={blocks}
                  only="cards"
                  height={120}
                />
              ),
            }))}
            onChange={(layout_mode) => update({ layout_mode })}
          />
          {look("cards", "Style", 3, (value) =>
            mini("cards", value, "cards", 90)
          )}
          {look("corners", "Corners", 4, (value) => (
            <span
              aria-hidden="true"
              className="mt-1 h-8 w-12 border-t-2 border-l-2 border-foreground/70"
              style={{
                borderTopLeftRadius:
                  cornerSizes[value as keyof typeof cornerSizes],
              }}
            />
          ))}
        </fieldset>
      </TabsContent>

      <TabsContent value="font">
        <fieldset disabled={disabled} className="min-w-0 space-y-5">
          {look("font", "Font", 3, (value) => (
            <span
              aria-hidden="true"
              className="py-1 text-3xl leading-none"
              style={{
                fontFamily:
                  value === "system"
                    ? "system-ui, sans-serif"
                    : `var(--bio-font-${value})`,
              }}
            >
              Aa
            </span>
          ))}
        </fieldset>
      </TabsContent>
    </Tabs>
  )
}
