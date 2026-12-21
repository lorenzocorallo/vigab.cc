import type { CSSProperties } from "react"
import type { BioBlock, BioPage } from "@/lib/schemas"
import {
  type BioStyle,
  isLookupableShortCode,
  isSafeHref,
} from "@/lib/validations"

type ThemeName = BioPage["theme_preset"]
type Theme = {
  label: string
  accent: string
  background: string
  surface: string
  border: string
  text: string
  muted: string
  /** What each "auto" style option means in this theme. */
  look: Pick<BioStyle, "background" | "cards" | "corners" | "font">
}

export const BIO_THEME_DETAILS: Record<ThemeName, Theme> = {
  "minimal-dark": {
    label: "Midnight",
    accent: "#b8e3d3",
    background: "#101113",
    surface: "#1b1c20",
    border: "#33353a",
    text: "#f0f3f1",
    muted: "#b6bfb8",
    look: {
      background: "glow",
      cards: "solid",
      corners: "round",
      font: "system",
    },
  },
  "clean-light": {
    label: "Daylight",
    accent: "#2f5bea",
    background: "#f6f7f9",
    surface: "#ffffff",
    border: "#e1e4ea",
    text: "#14171c",
    muted: "#59616e",
    look: {
      background: "plain",
      cards: "solid",
      corners: "round",
      font: "grotesk",
    },
  },
  "warm-editorial": {
    label: "Editorial",
    accent: "#176b5d",
    background: "#f5f1e8",
    surface: "#fffaf0",
    border: "#dfd3bf",
    text: "#2e261e",
    muted: "#675b4d",
    look: {
      background: "glow",
      cards: "solid",
      corners: "soft",
      font: "serif",
    },
  },
  "frosted-glass": {
    label: "Frosted",
    accent: "#9dbcff",
    background: "#0d1530",
    surface: "#39436b",
    border: "#5a668f",
    text: "#f4f6ff",
    muted: "#ccd4ee",
    look: {
      background: "aurora",
      cards: "glass",
      corners: "extra",
      font: "system",
    },
  },
  "neo-brutal": {
    label: "Brutal",
    accent: "#ff6b4a",
    background: "#fff1cf",
    surface: "#ffffff",
    border: "#111111",
    text: "#111111",
    muted: "#474747",
    look: {
      background: "dots",
      cards: "pop",
      corners: "soft",
      font: "display",
    },
  },
  terminal: {
    label: "Terminal",
    accent: "#5dff8f",
    background: "#080c09",
    surface: "#0f1611",
    border: "#28482f",
    text: "#cdf7d3",
    muted: "#86b98d",
    look: {
      background: "plain",
      cards: "outline",
      corners: "sharp",
      font: "mono",
    },
  },
  synthwave: {
    label: "Synthwave",
    accent: "#ff6fb1",
    background: "#150a2c",
    surface: "#241447",
    border: "#4b2f82",
    text: "#fbeeff",
    muted: "#c9b2e6",
    look: {
      background: "grid",
      cards: "solid",
      corners: "soft",
      font: "grotesk",
    },
  },
  forest: {
    label: "Forest",
    accent: "#e5bd5b",
    background: "#0f1f19",
    surface: "#183027",
    border: "#2f4d40",
    text: "#f1f3e8",
    muted: "#b3c4b6",
    look: {
      background: "glow",
      cards: "flat",
      corners: "round",
      font: "serif",
    },
  },
}

export function resolveBioTheme(preset: ThemeName, accent: string | null) {
  const name = Object.hasOwn(BIO_THEME_DETAILS, preset)
    ? preset
    : "minimal-dark"
  return {
    name,
    accent:
      accent && /^#[\da-f]{6}$/i.test(accent)
        ? accent
        : BIO_THEME_DETAILS[name].accent,
  }
}

/** Colors and data attributes of a page, with every "auto" option settled. */
export function resolveBioLook(
  page: Pick<BioPage, "theme_preset" | "accent_color" | "style">
) {
  const { name, accent } = resolveBioTheme(page.theme_preset, page.accent_color)
  const { look, ...theme } = BIO_THEME_DETAILS[name]
  const { style } = page
  const base = style.base_color
  // A custom background brings its own readable text and matching surfaces.
  const text = base ? getAccentTextColor(base) : theme.text
  const mix = (amount: number) =>
    `color-mix(in srgb, ${text} ${amount}%, ${base})`

  const vars = {
    "--bio-accent": accent,
    "--bio-on-accent": getAccentTextColor(accent),
    "--bio-background": base ?? theme.background,
    "--bio-surface": base ? mix(7) : theme.surface,
    "--bio-border": base ? mix(20) : theme.border,
    "--bio-text": text,
    "--bio-muted": base ? mix(82) : theme.muted,
  } as CSSProperties

  const pick = <K extends keyof typeof look>(key: K) =>
    style[key] === "auto" ? look[key] : style[key]

  return {
    name,
    vars,
    attributes: {
      "data-background": pick("background"),
      "data-cards": pick("cards"),
      "data-corners": pick("corners"),
      "data-font": pick("font"),
      "data-avatar": style.avatar_shape,
      "data-socials": style.socials,
      "data-motion": style.motion,
    },
  }
}

export function getAccentTextColor(hex: string) {
  const red = linearChannel(hex.slice(1, 3))
  const green = linearChannel(hex.slice(3, 5))
  const blue = linearChannel(hex.slice(5, 7))
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue

  const whiteContrast = 1.05 / (luminance + 0.05)
  const blackContrast = (luminance + 0.05) / 0.05
  return blackContrast >= whiteContrast ? "#000000" : "#ffffff"
}

function linearChannel(hex: string) {
  const value = Number.parseInt(hex, 16) / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

export function getBioHref(
  block: Pick<BioBlock, "url_id" | "direct_url" | "short_code">
) {
  if (block.url_id != null) {
    const code = block.short_code
    return code && isLookupableShortCode(code) ? `/${code}?src=bio` : null
  }

  return block.direct_url && isSafeHref(block.direct_url)
    ? block.direct_url
    : null
}

/** Split cards at each heading, preserving the input order. */
export function splitBioSections<T extends Pick<BioBlock, "block_type">>(
  blocks: readonly T[]
) {
  const sections: { heading: T | null; cards: T[] }[] = []
  let current: (typeof sections)[number] = { heading: null, cards: [] }

  for (const block of blocks) {
    if (block.block_type === "section") {
      if (current.heading || current.cards.length) sections.push(current)
      current = { heading: block, cards: [] }
    } else {
      current.cards.push(block)
    }
  }

  if (current.heading || current.cards.length) sections.push(current)
  return sections
}
