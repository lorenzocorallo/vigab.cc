/**
 * Single source of truth for QR Code generation options
 */

export interface QrOptionConfig<T extends string> {
  label: string
  options: readonly T[]
  default: T
  description?: string[]
}

export const QR_OPTIONS = {
  style: {
    label: "Style",
    options: ["plain", "styled"] as const,
    default: "plain" as const,
    description: [
      "A styled QR code will use a more aggressive error correction level to include the logo in the center.",
    ] as const,
  },
  background: {
    label: "Background",
    options: ["white", "color", "transparent"] as const,
    default: "white" as const,
    description: [
      "Transparent background should be used when placing the QR code on colored surfaces (like in a powerpoint presentation).",
      "When using a transparent background: always use high-contrast backgrounds and make sure the QR code is easily scannable in its final context.",
    ] as const,
  },
} as const satisfies Record<string, QrOptionConfig<string>>

// Derive TypeScript types from the configuration
export type QrOptionKey = keyof typeof QR_OPTIONS
export type QrOptionValue<K extends QrOptionKey> =
  (typeof QR_OPTIONS)[K]["options"][number]

export type QrOptions = {
  [K in QrOptionKey]: QrOptionValue<K>
} & {
  /** Color of the modules; null uses the default of the style. */
  color: string | null
  /** Used when `background` is "color". */
  backgroundColor: string
}

export const QR_STYLE_COLORS = { plain: "#000000", styled: "#1447e6" }

export function qrColors(options: QrOptions) {
  return {
    color: options.color ?? QR_STYLE_COLORS[options.style],
    background: {
      white: "#ffffff",
      color: options.backgroundColor,
      transparent: null,
    }[options.background],
  }
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Many scanners need clearly darker modules on a lighter background. */
export function isScannable(color: string, background: string | null) {
  const [dark, light] = [luminance(color), luminance(background ?? "#ffffff")]
  return light > dark && (light + 0.05) / (dark + 0.05) >= 4
}

// Helper to get default options
export function getDefaultQrOptions(): QrOptions {
  return {
    ...(Object.fromEntries(
      Object.entries(QR_OPTIONS).map(([key, config]) => [key, config.default])
    ) as Pick<QrOptions, QrOptionKey>),
    color: null,
    backgroundColor: "#f1f5f9",
  }
}
