import Image from "next/image"
import type { CSSProperties } from "react"
import type { BioIconKey } from "@/lib/bio-icon-keys"
import { BIO_ICONS } from "@/lib/bio-icons"
import type { BioBlock, BioPage } from "@/lib/schemas"
import { isAllowedImageUrl } from "@/lib/validations"
import styles from "./bio-page-view.module.css"
import {
  getAccentTextColor,
  getBioHref,
  resolveBioLook,
  splitBioSections,
} from "./bio-presentation"
import { CopyCard } from "./copy-card"
import { ShareButton } from "./share-button"

type Profile = Pick<
  BioPage,
  | "display_name"
  | "bio"
  | "badge_text"
  | "avatar_url"
  | "avatar_alt"
  | "lang"
  | "layout_mode"
  | "theme_preset"
  | "accent_color"
  | "style"
  | "vcard"
>

type Block = Pick<
  BioBlock,
  | "id"
  | "position"
  | "block_type"
  | "bento_size"
  | "is_featured"
  | "title"
  | "subtitle"
  | "content"
  | "icon_key"
  | "url_id"
  | "direct_url"
  | "short_code"
  | "image_url"
  | "image_alt"
  | "color"
>

export type BioPageViewProps = {
  page: Profile
  blocks: readonly Block[]
}

function BlockIcon({ name }: { name: Block["icon_key"] }) {
  if (!name || !Object.hasOwn(BIO_ICONS, name)) return null
  const Icon = BIO_ICONS[name as BioIconKey]
  return (
    <span className={styles.icon}>
      <Icon aria-hidden="true" size={16} color="currentColor" />
    </span>
  )
}

function SocialLinks({
  blocks,
  iconsOnly,
}: {
  blocks: readonly Block[]
  iconsOnly: boolean
}) {
  const links = blocks.flatMap((block) => {
    const href = getBioHref(block)
    if (!href) return []

    const label = block.title || block.subtitle || block.icon_key || href
    // Without an icon there would be nothing left to see.
    const hideLabel =
      iconsOnly && !!block.icon_key && Object.hasOwn(BIO_ICONS, block.icon_key)

    return (
      <li key={block.id}>
        <a
          className={styles.socialLink}
          data-block-id={block.id}
          data-icon-only={hideLabel}
          href={href}
          title={hideLabel ? label : undefined}
        >
          <BlockIcon name={block.icon_key} />
          <span className={hideLabel ? styles.hidden : undefined}>{label}</span>
        </a>
      </li>
    )
  })

  return links.length > 0 ? <ul className={styles.socials}>{links}</ul> : null
}

const githubRoutes = new Set([
  "topics",
  "features",
  "collections",
  "orgs",
  "users",
  "settings",
  "marketplace",
  "sponsors",
  "search",
  "explore",
  "trending",
  "enterprise",
  "events",
  "apps",
  "organizations",
  "login",
  "security",
  "about",
  "resources",
  "solutions",
  "site",
])

function repositoryPath(href: string) {
  const match = href.match(
    /^https?:\/\/(?:www\.)?(github\.com|gitlab\.com|codeberg\.org)\/([\w.-]+(?:\/[\w.-]+)+)\/?(?:[?#].*)?$/i
  )
  if (!match) return null
  const host = match[1].toLowerCase()
  const path = match[2]
  const parts = path.split("/")
  if (parts.some((part) => ["-", ".", ".."].includes(part))) return null
  if (host !== "gitlab.com" && parts.length !== 2) return null
  if (host === "github.com" && githubRoutes.has(parts[0].toLowerCase()))
    return null
  if (
    host === "gitlab.com" &&
    ["groups", "users", "explore", "help", "projects"].includes(
      parts[0].toLowerCase()
    )
  )
    return null
  return path
}

function BioCard({
  block,
  italian,
  index,
}: {
  block: Block
  italian: boolean
  index: number
}) {
  const isImage = block.block_type === "image"
  const href = block.block_type === "link" || isImage ? getBioHref(block) : null
  if (block.block_type === "link" && !href) return null

  const repo = block.block_type === "link" && href && repositoryPath(href)
  const kind =
    block.block_type === "link" &&
    (block.icon_key === "project" || block.icon_key === "repository")
      ? block.icon_key
      : repo
        ? "repository"
        : null
  const label =
    kind === "repository"
      ? repo || "Repository"
      : kind === "project"
        ? italian
          ? "Progetto"
          : "Project"
        : null
  const color =
    block.color && /^#[\da-f]{6}$/i.test(block.color) ? block.color : null
  const style = {
    "--index": Math.min(index, 12),
    ...(color && {
      "--card-fill": color,
      "--card-on-fill": getAccentTextColor(color),
    }),
  } as CSSProperties
  const attributes = {
    className: styles.card,
    style,
    "data-block-id": block.id,
    "data-kind": isImage ? "image" : kind,
    "data-featured": block.is_featured,
    "data-filled": !isImage && (block.is_featured || !!color),
    "data-size": block.bento_size,
    "data-rich": block.is_featured || block.bento_size === "2x2",
  }
  const title =
    block.title || (!isImage && !block.subtitle ? href || block.content : null)
  const isCopy = block.block_type === "copy"
  const body = (
    <>
      {isImage && block.image_url && (
        <Image
          className={styles.cover}
          src={block.image_url}
          alt={block.image_alt ?? ""}
          fill
          sizes="(min-width: 640px) 640px, 100vw"
        />
      )}
      {(block.icon_key || kind || block.is_featured) && (
        <div className={styles.meta}>
          <BlockIcon name={block.icon_key || kind} />
          {label && <span className={styles.metaLabel}>{label}</span>}
          {block.is_featured && (
            <span role="img" aria-label={italian ? "In evidenza" : "Featured"}>
              ★
            </span>
          )}
        </div>
      )}
      {(title || block.subtitle || block.content) && (
        <div className={styles.cardCopy}>
          {title && <div className={styles.cardTitle}>{title}</div>}
          {block.subtitle && (
            <p className={styles.cardSubtitle}>{block.subtitle}</p>
          )}
          {block.content && !isCopy && (
            <p className={styles.cardContent}>{block.content}</p>
          )}
        </div>
      )}
      {href && (
        <span aria-hidden="true" className={styles.arrow}>
          {"\u2197\uFE0E"}
        </span>
      )}
    </>
  )

  if (isCopy)
    return (
      <CopyCard
        {...attributes}
        text={block.content ?? ""}
        labels={italian ? ["Copia", "Copiato"] : ["Copy", "Copied"]}
        labelClassName={styles.copyLabel}
      >
        {body}
      </CopyCard>
    )

  return href ? (
    <a {...attributes} href={href}>
      {body}
    </a>
  ) : (
    <div {...attributes}>{body}</div>
  )
}

function isCard(block: Block) {
  switch (block.block_type) {
    case "section":
    case "text":
      return true
    case "link":
      return getBioHref(block) !== null
    case "copy":
      return !!block.content
    case "image":
      return !!block.image_url && isAllowedImageUrl(block.image_url)
    default:
      return false
  }
}

/** Backgrounds that stay in place while the page scrolls over them. */
const backdrops = new Set<string>(["mesh", "photo", "horizon"])

export function BioPageView({ page, blocks }: BioPageViewProps) {
  const look = resolveBioLook(page)
  const photo =
    page.avatar_url && isAllowedImageUrl(page.avatar_url)
      ? page.avatar_url
      : null
  // Without a photo, the big name carries the page instead.
  const header =
    look.attributes["data-header"] === "hero" && !photo
      ? "poster"
      : look.attributes["data-header"]
  const background =
    look.attributes["data-background"] === "photo" && !photo
      ? "mesh"
      : look.attributes["data-background"]
  // Lines can also break after a hyphen.
  const longestWord = Math.max(
    1,
    ...(page.display_name.match(/[^\s-]+-?/g) ?? []).map((word) => word.length)
  )
  const ordered = [...blocks].sort((a, b) => a.position - b.position)
  const socials = ordered.filter((block) => block.block_type === "social")
  const cards = ordered.filter(isCard)
  const order = new Map(cards.map((block, index) => [block.id, index]))
  const sections = splitBioSections(cards)

  return (
    <main
      className={styles.page}
      data-bio-theme={look.name}
      lang={page.lang}
      style={look.vars}
      {...look.attributes}
      data-header={header}
      data-background={background}
    >
      {backdrops.has(background) && (
        <div className={styles.backdrop} aria-hidden="true">
          {background === "photo" && photo && (
            <Image src={photo} alt="" fill sizes="128px" />
          )}
          <span className={styles.grain} />
        </div>
      )}
      <div
        className={styles.layout}
        data-layout={page.layout_mode}
        data-profile={page.style.profile}
      >
        <header
          className={styles.profile}
          data-block-id="profile"
          style={{ "--longest-word": longestWord } as CSSProperties}
        >
          {photo &&
            (header === "hero" ? (
              <div className={styles.hero}>
                <Image
                  src={photo}
                  alt={page.avatar_alt}
                  priority
                  fill
                  sizes="(min-width: 640px) 480px, 100vw"
                />
              </div>
            ) : (
              <Image
                className={styles.avatar}
                src={photo}
                alt={page.avatar_alt}
                priority
                width={104}
                height={104}
              />
            ))}
          {page.badge_text && <p className={styles.badge}>{page.badge_text}</p>}
          <h1 className={styles.name}>{page.display_name}</h1>
          {page.bio && <p className={styles.bio}>{page.bio}</p>}
          <SocialLinks
            blocks={socials}
            iconsOnly={page.style.socials === "icons"}
          />
          {(page.vcard || page.style.share) && (
            <div className={styles.actions}>
              {page.vcard && (
                <a className={styles.socialLink} href="/contact.vcf">
                  {page.lang.startsWith("it")
                    ? "Salva contatto"
                    : "Save contact"}
                </a>
              )}
              {page.style.share && (
                <ShareButton
                  title={page.display_name}
                  italian={page.lang.startsWith("it")}
                />
              )}
            </div>
          )}
        </header>
        {sections.length > 0 && (
          <div className={styles.sections}>
            {sections.map(({ heading, cards }) => (
              <div key={heading?.id ?? "intro"} className={styles.section}>
                {heading && (heading.title || heading.subtitle) && (
                  <div
                    className={styles.sectionHeader}
                    data-block-id={heading.id}
                  >
                    <h2>{heading.title || heading.subtitle}</h2>
                    {heading.title && heading.subtitle && (
                      <p>{heading.subtitle}</p>
                    )}
                  </div>
                )}
                {cards.length > 0 && (
                  <div className={styles.cards}>
                    {cards.map((block) => (
                      <BioCard
                        italian={page.lang.startsWith("it")}
                        key={block.id}
                        block={block}
                        index={order.get(block.id) ?? 0}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
