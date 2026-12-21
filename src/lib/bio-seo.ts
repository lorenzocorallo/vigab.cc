import { getBioHref } from "@/components/bio/bio-presentation"
import type { BioBlock, BioPage } from "./schemas"

/** Where a page lives; `null` is the main one. */
export const bioPath = (slug: string | null) => (slug ? `/p/${slug}` : "/")

/** Tells search engines whose page this is and which profiles are theirs. */
export function personJsonLd(
  page: Pick<
    BioPage,
    "display_name" | "bio" | "avatar_url" | "lang" | "slug" | "vcard"
  >,
  blocks: readonly Pick<
    BioBlock,
    "block_type" | "url_id" | "direct_url" | "short_code"
  >[],
  domain: string
) {
  const site = `https://${domain}`
  // Short links only redirect to a profile, so they do not identify it.
  const profiles = blocks.flatMap((block) => {
    const href = block.block_type === "social" && getBioHref(block)
    return href && /^https?:/i.test(href) ? [href] : []
  })
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: site + bioPath(page.slug),
    inLanguage: page.lang,
    mainEntity: {
      "@type": "Person",
      // The same person on every page of the site.
      "@id": `${site}/#person`,
      name: page.display_name,
      url: site,
      description: page.bio || undefined,
      image: page.avatar_url ? new URL(page.avatar_url, site).href : undefined,
      jobTitle: page.vcard?.title || undefined,
      worksFor: page.vcard?.organization
        ? { "@type": "Organization", name: page.vcard.organization }
        : undefined,
      sameAs: profiles.length ? [...new Set(profiles)] : undefined,
    },
  }
}

/** JSON that cannot close the script element it is written in. */
export const jsonLdScript = (data: unknown) =>
  JSON.stringify(data).replace(/</g, "\\u003c")
