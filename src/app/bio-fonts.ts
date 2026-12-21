import {
  Bricolage_Grotesque,
  Fraunces,
  JetBrains_Mono,
  Nunito,
  Space_Grotesk,
} from "next/font/google"

// Self-hosted at build time. Without preload, a visitor only downloads the
// font the page is set to.
const grotesk = Space_Grotesk({
  subsets: ["latin"],
  preload: false,
  variable: "--bio-font-grotesk",
})
const rounded = Nunito({
  subsets: ["latin"],
  preload: false,
  variable: "--bio-font-rounded",
})
const serif = Fraunces({
  subsets: ["latin"],
  preload: false,
  variable: "--bio-font-serif",
})
const display = Bricolage_Grotesque({
  subsets: ["latin"],
  preload: false,
  variable: "--bio-font-display",
})
const mono = JetBrains_Mono({
  subsets: ["latin"],
  preload: false,
  variable: "--bio-font-mono",
})

export const bioFontVariables = [grotesk, rounded, serif, display, mono]
  .map((font) => font.variable)
  .join(" ")
