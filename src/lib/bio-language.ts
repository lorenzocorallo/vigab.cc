import type { BioBlock, BioPage } from "./schemas"

type Page = Pick<
  BioPage,
  "lang" | "bio" | "badge_text" | "avatar_alt" | "translation"
>
type Block = Pick<
  BioBlock,
  "title" | "subtitle" | "content" | "image_alt" | "period" | "translation"
>

const base = (lang: string) => lang.toLowerCase().split("-")[0]

/** Whether browsers know what to do with it: "en" and "pt-BR", not "en_US". */
export function isLanguageTag(lang: string) {
  try {
    return Intl.getCanonicalLocales(lang).length === 1
  } catch {
    return false
  }
}

/** "en" and "en-US" are one language: visitors could only ever get the first. */
export const sameLanguage = (a: string, b: string) => base(a) === base(b)

/**
 * Language to answer in: the one asked for, else the first one the browser
 * accepts, else English for visitors who read neither. Clients that state no
 * preference, like search engines, get the main one.
 */
export function pickLanguage(
  { lang, translation }: Pick<BioPage, "lang" | "translation">,
  acceptLanguage: string | null,
  asked?: string | null
): string {
  if (!translation) return lang
  const offered = [lang, translation.lang]
  const find = (wanted: string) =>
    offered.find((l) => sameLanguage(l, wanted.trim()))
  const chosen = asked && find(asked)
  if (chosen) return chosen
  if (!acceptLanguage) return lang

  const accepted = acceptLanguage
    .split(",")
    .map((entry) => {
      const [tag, ...params] = entry.trim().split(";")
      const q = params.find((p) => p.trim().startsWith("q="))
      return { tag, q: q ? Number(q.trim().slice(2)) || 0 : 1 }
    })
    .filter(({ q }) => q > 0)
    .sort((a, b) => b.q - a.q)
  for (const { tag } of accepted) {
    if (tag === "*") return lang
    const match = find(tag)
    if (match) return match
  }
  return find("en") ?? lang
}

/** The page in one of its languages. Missing translations stay as they are. */
export function localizeBio<P extends Page, B extends Block>(
  { page, blocks }: { page: P; blocks: readonly B[] },
  lang: string
): { page: P & { other_lang: string | null }; blocks: B[] } {
  const { translation } = page
  if (!translation || lang !== translation.lang)
    return {
      page: { ...page, other_lang: translation?.lang ?? null },
      blocks: [...blocks],
    }
  return {
    page: {
      ...page,
      lang: translation.lang,
      other_lang: page.lang,
      bio: translation.bio || page.bio,
      badge_text: translation.badge_text || page.badge_text,
      avatar_alt: translation.avatar_alt || page.avatar_alt,
    },
    blocks: blocks.map((block) => ({
      ...block,
      title: block.translation?.title || block.title,
      subtitle: block.translation?.subtitle || block.subtitle,
      content: block.translation?.content || block.content,
      image_alt: block.translation?.image_alt || block.image_alt,
      period: block.translation?.period || block.period,
    })),
  }
}
