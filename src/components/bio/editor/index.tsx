"use client"

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  Copy,
  ExternalLink,
  Loader2,
  Palette,
  Redo2,
  Rows3,
  Undo2,
} from "lucide-react"
import { useEffect, useReducer, useRef, useState } from "react"
import { toast } from "sonner"
import { bioFontVariables } from "@/app/bio-fonts"
import type { DashboardProps } from "@/components/dashboard"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  type BioPagePutInput,
  type BioPageWithBlocksApiResponse,
  BioPageWithBlocksResponse,
} from "@/lib/bio-contract"
import { bioPath } from "@/lib/bio-seo"
import { copyToClipboard } from "@/lib/clipboard"
import { cn } from "@/lib/utils"
import { AddDialog, type Placement } from "./add-dialog"
import { RequestError, request } from "./api"
import { BlockPanel } from "./block-panel"
import { ContentPanel } from "./content-panel"
import { DesignPanel } from "./design-panel"
import {
  type Block,
  blockProblem,
  type Doc,
  documentBody,
  fingerprint,
  historyReducer,
  moveBlock,
  newBlock,
  normalize,
  pageBody,
  pageProblem,
  startHistory,
  withIds,
} from "./model"
import { Pages } from "./pages"
import { Preview } from "./preview"
import { ProfilePanel } from "./profile-panel"
import { BioEditorSkeleton } from "./skeleton"
import { Stats } from "./stats"

type Saved = { doc: Doc; revision: string | null }
type Tab = "content" | "design"
/** Selected in place of a block: the photo, name and bio. */
const PROFILE = "profile"

/** Query string that picks a page; `null` is the main one. */
const on = (slug: string | null) =>
  slug ? `?page=${encodeURIComponent(slug)}` : ""

const loadBio = async (slug: string | null) =>
  BioPageWithBlocksResponse.nullable().parse(
    await request(`bio/page${on(slug)}`)
  )

function toSaved(data: BioPageWithBlocksApiResponse | null): Saved {
  return {
    revision: data?.page.updated_at.toISOString() ?? null,
    doc: {
      page: pageBody(data?.page ?? { display_name: "Your name" }),
      blocks: data?.blocks.map(normalize) ?? [],
    },
  }
}

/** Shared with the dashboard, which prefetches it before the Bio tab opens. */
export const bioQuery = (readUrls: boolean, slug: string | null = null) =>
  queryOptions({
    queryKey: ["bio", readUrls, slug],
    queryFn: () => loadBio(slug),
    // Keep the data for the whole session and revalidate in the background on
    // open, so switching tabs never falls back to the loading state.
    gcTime: Number.POSITIVE_INFINITY,
    staleTime: 0,
  })

export function BioEditor(props: DashboardProps) {
  const [slug, setSlug] = useState<string | null>(null)
  const query = useQuery(bioQuery(props.readUrls, slug))
  if (query.data === undefined) {
    if (!query.error) return <BioEditorSkeleton />
    return (
      <p role="alert" className="container mx-auto p-6 text-sm">
        The bio could not be loaded: {query.error.message}{" "}
        <Button
          variant="outline"
          size="sm"
          onClick={() => void query.refetch()}
        >
          Try again
        </Button>
      </p>
    )
  }
  return (
    <Editor
      key={slug}
      {...props}
      slug={slug}
      go={setSlug}
      initial={toSaved(query.data)}
    />
  )
}

function Editor({
  initial,
  readUrls,
  writeUrls,
  writeBio,
  slug,
  go,
}: DashboardProps & {
  initial: Saved
  slug: string | null
  go: (slug: string | null) => void
}) {
  const client = useQueryClient()
  const [saved, setSaved] = useState(initial)
  const [history, dispatch] = useReducer(
    historyReducer,
    initial.doc,
    startHistory
  )
  const [tab, setTab] = useState<Tab>("content")
  const [selected, setSelected] = useState<string | null>(null)
  // Where the next thing goes, while the "Add" dialog is open.
  const [adding, setAdding] = useState<Placement | null>(null)
  const [lastPlacement, setLastPlacement] = useState<Placement>("link")
  // Small screens show either the fields or the preview.
  const [showPreview, setShowPreview] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  const { page, blocks } = history.present
  const block = blocks.find((b) => b.key === selected)
  const dirty = fingerprint(history.present) !== fingerprint(saved.doc)

  const change = (doc: (doc: Doc) => Doc, tag?: string) =>
    dispatch({ type: "change", doc, tag, at: Date.now() })
  const updatePage = (values: Partial<BioPagePutInput>, tag?: string) =>
    change((doc) => ({ ...doc, page: { ...doc.page, ...values } }), tag)
  const updateBlock = (key: string, values: Partial<Block>, tag?: string) =>
    change(
      (doc) => ({
        ...doc,
        blocks: doc.blocks.map((b) =>
          b.key === key ? { ...b, ...values } : b
        ),
      }),
      tag && `${key}:${tag}`
    )
  const insert = (added: Block, index: number) =>
    change((doc) =>
      doc.blocks.some((b) => b.key === added.key)
        ? doc
        : { ...doc, blocks: doc.blocks.toSpliced(index, 0, added) }
    )
  const remove = (removed: Block, next: string | null = null) => {
    const index = blocks.findIndex((b) => b.key === removed.key)
    change((doc) => ({
      ...doc,
      blocks: doc.blocks.filter((b) => b.key !== removed.key),
    }))
    setSelected(next)
    toast("Block deleted", {
      action: { label: "Undo", onClick: () => insert(removed, index) },
    })
  }
  const open = (key: string | null) => {
    setSelected(key ?? PROFILE)
    setTab("content")
    setShowPreview(false)
  }
  const startAdding = (placement: Placement) => {
    setLastPlacement(placement)
    setAdding(placement)
  }
  const add = (added: Block, openIt: boolean) => {
    insert(added, blocks.length)
    setAdding(null)
    if (openIt) open(added.key)
    else
      toast.success(`${added.title || "Link"} added`, {
        action: { label: "Edit", onClick: () => open(added.key) },
      })
  }
  const listActions = {
    disabled: !writeBio,
    edit: (b: Block) => setSelected(b.key),
    toggle: (b: Block) => updateBlock(b.key, { is_active: !b.is_active }),
    move: (from: string, to: string) =>
      change((doc) => ({ ...doc, blocks: moveBlock(doc.blocks, from, to) })),
  }

  const reload = useMutation({
    mutationFn: () => loadBio(slug),
    onSuccess: (data) => {
      const fresh = toSaved(data)
      client.setQueryData(bioQuery(readUrls, slug).queryKey, data)
      setSaved(fresh)
      dispatch({ type: "reset", doc: fresh.doc })
    },
    onError: (error) => toast.error(error.message),
  })

  const saving = useMutation({
    mutationFn: async (doc: Doc) =>
      BioPageWithBlocksResponse.parse(
        await request(
          `bio/document${on(slug)}`,
          "PUT",
          documentBody(doc, saved.doc, saved.revision)
        )
      ),
    onSuccess: (result, doc) => {
      // Blocks come back in the order they were sent.
      const ids = new Map(
        doc.blocks.map((b, index) => [b.key, result.blocks[index].id])
      )
      dispatch({ type: "saved", ids })
      setSaved({
        doc: withIds(doc, ids),
        revision: result.page.updated_at.toISOString(),
      })
      client.setQueryData(bioQuery(readUrls, slug).queryKey, result)
      void client.invalidateQueries({ queryKey: ["bio-pages"] })
      void client.invalidateQueries({ queryKey: ["bio-block-clicks"] })
      toast.success(
        doc.page.is_published ? "Saved. Your page is updated." : "Draft saved."
      )
    },
    onError: (error) =>
      toast.error(error.message, {
        action:
          error instanceof RequestError && error.status === 409
            ? {
                label: "Discard mine and reload",
                onClick: () => reload.mutate(),
              }
            : undefined,
      }),
  })

  // The first data can come from the cache. Take over the background refresh,
  // or the first save would be refused as stale; never replace a draft.
  useEffect(() => {
    if (dirty || saving.isPending) return
    if ((initial.revision ?? "") <= (saved.revision ?? "")) return
    setSaved(initial)
    dispatch({ type: "reset", doc: initial.doc })
  }, [initial, saved.revision, dirty, saving.isPending])

  const save = () => {
    if (!writeBio || !dirty || saving.isPending) return
    const pageError = pageProblem(page)
    const broken = blocks.find(blockProblem)
    if (pageError || broken) {
      open(pageError ? null : (broken?.key ?? null))
      toast.error(pageError ?? (broken && blockProblem(broken)))
      return
    }
    saving.mutate(history.present)
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // The editor stays mounted while the short links are shown.
      if (!root.current?.offsetParent) return
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      const key = event.key.toLowerCase()
      const inSearch =
        event.target instanceof HTMLInputElement &&
        (event.target.type === "search" ||
          !!event.target.closest("[role=dialog]"))
      if (key === "s") {
        event.preventDefault()
        save()
      } else if ((key === "z" || key === "y") && !inSearch && writeBio) {
        event.preventDefault()
        dispatch({ type: key === "y" || event.shiftKey ? "redo" : "undo" })
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  })

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  return (
    <div
      ref={root}
      className={cn(
        "container mx-auto flex flex-col gap-4 px-3 pt-4 pb-4 sm:px-6 lg:h-[calc(100dvh-4rem)]",
        bioFontVariables
      )}
    >
      <div className="sticky top-0 z-20 -mx-3 flex flex-wrap items-center gap-2 border-b bg-background px-3 py-2 sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:px-0 lg:pt-0">
        {writeBio ? (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Undo"
              title="Undo (Ctrl/⌘ Z)"
              disabled={!history.past.length}
              onClick={() => dispatch({ type: "undo" })}
            >
              <Undo2 />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Redo"
              title="Redo (Ctrl/⌘ Shift Z)"
              disabled={!history.future.length}
              onClick={() => dispatch({ type: "redo" })}
            >
              <Redo2 />
            </Button>
            <output className="text-xs text-muted-foreground max-sm:hidden">
              {dirty ? "Unsaved changes" : "All changes saved"}
            </output>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">Read-only</span>
        )}
        <Pages slug={slug} dirty={dirty} writeBio={writeBio} go={go} />
        <Stats />
        <div className="ml-auto flex items-center gap-2">
          <label
            htmlFor="bio-published"
            className="flex items-center gap-2 text-sm"
          >
            {page.is_published ? "Public" : "Draft"}
            <Switch
              id="bio-published"
              aria-label="Public"
              disabled={!writeBio}
              checked={page.is_published}
              onCheckedChange={(is_published) => updatePage({ is_published })}
            />
          </label>
          {saved.doc.page.is_published && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  copyToClipboard(`${window.location.origin}/${slug ?? ""}`)
                }
              >
                <Copy />
                <span className="max-sm:sr-only">Copy link</span>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <a href={bioPath(slug)} target="_blank" rel="noopener">
                  <ExternalLink />
                  <span className="max-sm:sr-only">View page</span>
                </a>
              </Button>
            </>
          )}
          {writeBio && (
            <Button
              size="sm"
              title="Save (Ctrl/⌘ S)"
              disabled={!dirty || saving.isPending}
              onClick={save}
            >
              {saving.isPending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          )}
        </div>
      </div>

      <div className="flex gap-1 rounded-lg bg-muted p-1 lg:hidden">
        {[false, true].map((preview) => (
          <button
            key={String(preview)}
            type="button"
            aria-pressed={showPreview === preview}
            className="flex-1 rounded-md py-1.5 text-sm text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground"
            onClick={() => setShowPreview(preview)}
          >
            {preview ? "Preview" : "Edit"}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 gap-6 lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)]">
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          className={cn(
            "min-h-0 min-w-0 gap-4",
            showPreview && "max-lg:hidden"
          )}
        >
          <TabsList className="w-full shrink-0">
            <TabsTrigger value="content">
              <Rows3 /> Content
            </TabsTrigger>
            <TabsTrigger value="design">
              <Palette /> Design
            </TabsTrigger>
          </TabsList>
          <div className="min-h-0 min-w-0 flex-1 lg:overflow-y-auto lg:[scrollbar-width:thin] lg:-mx-1 lg:px-1 lg:pr-3">
            <TabsContent value="content">
              <fieldset disabled={!writeBio} className="min-w-0">
                {block ? (
                  <BlockPanel
                    key={block.key}
                    block={block}
                    page={page}
                    readUrls={readUrls}
                    writeUrls={writeUrls}
                    update={(values, tag) =>
                      updateBlock(block.key, values, tag)
                    }
                    close={() => setSelected(null)}
                    duplicate={() => {
                      const copy = newBlock(block)
                      insert(copy, blocks.indexOf(block) + 1)
                      setSelected(copy.key)
                    }}
                    remove={() => remove(block)}
                  />
                ) : selected === PROFILE ? (
                  <ProfilePanel
                    {...listActions}
                    page={page}
                    update={updatePage}
                    close={() => setSelected(null)}
                    addIcon={() => startAdding("social")}
                    blocks={blocks.filter((b) => b.block_type === "social")}
                    remove={(b) => remove(b, PROFILE)}
                  />
                ) : (
                  <ContentPanel
                    {...listActions}
                    page={page}
                    blocks={blocks}
                    add={startAdding}
                    editProfile={() => setSelected(PROFILE)}
                    remove={remove}
                  />
                )}
              </fieldset>
            </TabsContent>
            <TabsContent value="design">
              <DesignPanel
                page={page}
                blocks={blocks}
                disabled={!writeBio}
                update={updatePage}
                addPhoto={() => open(null)}
              />
            </TabsContent>
          </div>
        </Tabs>
        <section
          aria-label="Preview"
          className={cn(
            "min-h-0 min-w-0 max-lg:h-[calc(100dvh-13rem)]",
            !showPreview && "max-lg:hidden"
          )}
        >
          <Preview
            doc={history.present}
            selected={tab === "content" ? selected : null}
            select={(key) => open(key)}
          />
        </section>
      </div>
      <AddDialog
        open={adding !== null}
        close={() => setAdding(null)}
        placement={lastPlacement}
        readUrls={readUrls}
        add={add}
      />
    </div>
  )
}
