import type { BioVcard } from "./validations"

const escapeValue = (value: string) =>
  value.replace(/[\\,;]/g, "\\$&").replace(/\r\n|\r|\n/g, "\\n")

/** A vCard 3.0 document. Empty fields are left out. */
export function buildVcard(name: string, url: string, card: BioVcard) {
  const lines = [
    ["N", `${escapeValue(name)};;;;`],
    ["FN", escapeValue(name)],
    ["EMAIL;TYPE=INTERNET", escapeValue(card.email)],
    ["TEL", escapeValue(card.phone)],
    ["ORG", escapeValue(card.organization)],
    ["TITLE", escapeValue(card.title)],
    ["URL", escapeValue(url)],
  ].filter(([, value]) => value)
  return [
    "BEGIN:VCARD",
    "VERSION:3.0",
    ...lines.map(([key, value]) => `${key}:${value}`),
    "END:VCARD",
    "",
  ].join("\r\n")
}
