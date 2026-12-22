"use client"

import { SiGithub as Github } from "@icons-pack/react-simple-icons"
import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import {
  Download,
  FileCodeCorner,
  KeyRound,
  LogOut,
  Plus,
  Search,
  Star,
  Tag,
  Unlink,
  Upload,
  X,
} from "lucide-react"
import Image from "next/image"
import Link from "next/link"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useDebounce } from "use-debounce"
import logo from "@/assets/logo.png"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { env } from "@/env"
import { useAllTags, useUrls } from "@/hooks/urls"
import type { Role } from "@/lib/auth"
import type { UrlRecord, UrlsQueryParams } from "@/lib/schemas"
import { cn, getTagColor } from "@/lib/utils"
import { AliasStatsDialog } from "./alias-stats-dialog"
import { AnalyticsDialog } from "./analytics-dialog"
import { ApiTokensDialog } from "./api-tokens-dialog"
import { BioEditor, bioQuery } from "./bio/editor"
import { CreateUrlDialog } from "./create-url-dialog"
import { DeleteUrlDialog } from "./delete-url-dialog"
import { EditUrlDialog } from "./edit-url-dialog"
import { IconButton } from "./icon-button"
import { ImportLinksDialog } from "./import-links-dialog"
import { PaginationControls } from "./pagination"
import { QrCodeDialog } from "./qr-code-dialog"
import { Badge } from "./ui/badge"
import { Toggle } from "./ui/toggle"
import { MobileRow, UrlRecordRow } from "./url-record-row"

export interface DashboardProps {
  user?: { name: string; email: string }
  userRole?: Role
  readUrls: boolean
  writeUrls: boolean
  readBio: boolean
  writeBio: boolean
  manageTokens?: boolean
  authEnabled?: boolean
}

export function Dashboard(props: DashboardProps) {
  const [bio, setBio] = useState(!props.readUrls)
  const [bioOpened, setBioOpened] = useState(!props.readUrls)
  const [creating, setCreating] = useState(false)
  const client = useQueryClient()
  useEffect(() => {
    if (props.readBio) void client.prefetchQuery(bioQuery(props.readUrls))
  }, [client, props.readBio, props.readUrls])
  // Both sections stay mounted, so filters and drafts survive the switch.
  return (
    <div
      data-dashboard
      className="container mx-auto flex flex-col gap-6 p-3 sm:p-6"
    >
      <DashboardHeader
        {...props}
        bio={bio}
        show={(next) => {
          if (next) setBioOpened(true)
          // The links stay mounted, so nothing else refreshes old data.
          else if (bio)
            for (const key of ["urls", "tags"])
              void client.refetchQueries(
                { queryKey: [key], type: "active", stale: true },
                { cancelRefetch: false }
              )
          setBio(next)
        }}
        create={() => setCreating(true)}
      />
      {props.readUrls && (
        <div hidden={bio}>
          <ShortLinks {...props} />
        </div>
      )}
      {props.readBio && bioOpened && (
        <div hidden={!bio}>
          <BioEditor {...props} />
        </div>
      )}
      <CreateUrlDialog
        open={creating}
        onOpenChange={setCreating}
        onSuccess={() => {
          refreshLinks(client)
          setCreating(false)
        }}
      />
    </div>
  )
}

function refreshLinks(client: QueryClient) {
  for (const key of ["urls", "tags", "analytics"])
    void client.invalidateQueries({ queryKey: [key] })
}

/** The same in every section, so nothing at the top moves between them. */
function DashboardHeader({
  bio,
  show,
  create,
  readUrls,
  readBio,
  writeUrls,
  writeBio,
  user,
  userRole = "admin",
  manageTokens,
  authEnabled = true,
}: DashboardProps & {
  bio: boolean
  show: (bio: boolean) => void
  create: () => void
}) {
  const [tokensOpen, setTokensOpen] = useState(false)
  const sections = [
    ...(readUrls ? [{ value: "links", label: "Short Links" }] : []),
    ...(readBio ? [{ value: "bio", label: "Bio" }] : []),
  ]
  return (
    <header className="flex items-center justify-between gap-4 max-md:flex-col">
      <div className="flex items-center gap-4">
        <Image
          src={logo}
          alt="PoliNetwork Logo"
          className="h-16 w-16 rounded-md bg-white p-2"
        />
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold">{env.NEXT_PUBLIC_DOMAIN}</h1>
          <nav
            aria-label="Dashboard"
            className="flex w-fit items-center gap-1 rounded-lg bg-muted p-1"
          >
            {sections.map(({ value, label }) => {
              const current = (value === "bio") === bio
              return (
                <Button
                  key={value}
                  size="sm"
                  aria-pressed={current}
                  variant={current ? "default" : "ghost"}
                  onClick={() => show(value === "bio")}
                >
                  {label}
                </Button>
              )
            })}
          </nav>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!writeUrls && !writeBio && (
          <Badge variant="secondary" className="text-xs uppercase">
            {userRole} · Read-only
          </Badge>
        )}
        {authEnabled && (
          <IconButton
            asChild
            size="icon-lg"
            variant="outline"
            label={
              user
                ? `Logout (${user.email || user.name} · ${userRole})`
                : "Logout"
            }
          >
            <a href="/auth/logout">
              <LogOut />
            </a>
          </IconButton>
        )}
        <IconButton
          asChild
          size="icon-lg"
          variant="outline"
          label="Source code on GitHub"
        >
          <a
            href="https://github.com/viganogabriele/vigab.cc"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Github />
          </a>
        </IconButton>
        <IconButton asChild variant="outline" size="icon-lg" label="API docs">
          <Link href="/api" target="_blank" rel="noopener noreferrer">
            <FileCodeCorner />
          </Link>
        </IconButton>
        {manageTokens && (
          <IconButton
            size="icon-lg"
            variant="outline"
            label="API tokens"
            onClick={() => setTokensOpen(true)}
          >
            <KeyRound />
          </IconButton>
        )}
        {writeUrls && (
          <Button size="lg" onClick={create}>
            <Plus />
            <span>New short link</span>
          </Button>
        )}
      </div>
      <ApiTokensDialog open={tokensOpen} onOpenChange={setTokensOpen} />
    </header>
  )
}

function ShortLinks({ writeUrls: canWrite }: DashboardProps) {
  const [desktop, setDesktop] = useState(false)
  useEffect(() => {
    const media = window.matchMedia("(min-width: 64rem)")
    const update = () => setDesktop(media.matches)
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])
  const [searchInput, setSearchInput] = useState("")
  const [debouncedSearch] = useDebounce(searchInput, 300)
  const [qp, setQueryParams] = useState<UrlsQueryParams>({
    page: 1,
    limit: 10,
    sortBy: "created_at",
    sortOrder: "desc",
  })

  // A pasted "https://vigab.cc/code" should find the link with that code.
  const typed = debouncedSearch.trim()
  const ownLink = typed.replace(/^https?:\/\//i, "")
  const prefix = `${env.NEXT_PUBLIC_DOMAIN}/`
  const search = ownLink.toLowerCase().startsWith(prefix.toLowerCase())
    ? ownLink.slice(prefix.length)
    : typed

  const { urls, pagination, loading, updating, error, refetch } = useUrls(
    { ...qp, search: search || undefined },
    { keepPrevious: true }
  )
  const { tags: allTags } = useAllTags()
  const client = useQueryClient()
  const refresh = () => refreshLinks(client)

  // Deleting the last row of the last page leaves it empty: step back.
  const lastPage = Math.max(1, pagination?.totalPages ?? 1)
  useEffect(() => {
    if (!pagination || updating) return
    setQueryParams((prev) =>
      (prev.page ?? 1) > lastPage ? { ...prev, page: lastPage } : prev
    )
  }, [pagination, updating, lastPage])

  const [importOpen, setImportOpen] = useState(false)
  const [editing, setEditing] = useState<UrlRecord>()
  const [deleting, setDeleting] = useState<UrlRecord>()
  const [aliasStatsDialog, setAliasStatsDialog] = useState<{
    open: boolean
    url?: UrlRecord
  }>({ open: false })
  const [analyticsDialog, setAnalyticsDialog] = useState<{
    open: boolean
    url?: UrlRecord
  }>({ open: false })
  const [qrDialog, setQrDialog] = useState<{
    open: boolean
    url?: UrlRecord
    aliasCode?: string
  }>({ open: false })

  const handleStarredToggle = () => {
    setQueryParams((prev) => ({
      ...prev,
      customOnly: !prev.customOnly,
      page: 1,
    }))
  }

  const handleTagFilter = (tag: string) => {
    setQueryParams((prev) => ({
      ...prev,
      tag: tag === "__all__" ? undefined : tag,
      page: 1,
    }))
  }

  const handleSortChange = (value: string) => {
    const [sortBy, sortOrder] = value.split("-") as [
      UrlsQueryParams["sortBy"],
      UrlsQueryParams["sortOrder"],
    ]
    setQueryParams((prev) => ({
      ...prev,
      sortBy,
      sortOrder,
      page: 1,
    }))
  }

  const handlePageChange = (page: number) => {
    setQueryParams((prev) => ({ ...prev, page }))
  }
  const handleLimitChange = (limit: number) => {
    setQueryParams((prev) => ({ ...prev, limit, page: 1 }))
  }

  const handleToggleStar = async (url: UrlRecord) => {
    try {
      const response = await fetch(`/api/urls/${url.short_code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_starred: !url.is_starred }),
      })
      if (!response.ok) throw new Error("Request failed")
      refresh()
    } catch {
      toast.error("Failed to update star")
    }
  }

  const clearFilters = () => {
    setSearchInput("")
    setQueryParams((prev) => ({
      ...prev,
      tag: undefined,
      customOnly: false,
      brokenOnly: false,
      bio: undefined,
      page: 1,
    }))
  }

  const currentSort = `${qp.sortBy}-${qp.sortOrder}`
  const activeTag = qp.tag
  const filtered = Boolean(
    search || activeTag || qp.customOnly || qp.brokenOnly || qp.bio
  )
  const rowProps = {
    canWrite,
    search,
    onDelete: setDeleting,
    onEdit: setEditing,
    onQrCode: (url: UrlRecord) => setQrDialog({ open: true, url }),
    onToggleStar: handleToggleStar,
    onAliases: (url: UrlRecord) => setAliasStatsDialog({ open: true, url }),
    onAnalytics: (url: UrlRecord) => setAnalyticsDialog({ open: true, url }),
    onTag: handleTagFilter,
  }

  return (
    <>
      <Card>
        <CardHeader className="max-md:flex max-md:flex-col max-sm:px-3">
          <CardTitle>Your links</CardTitle>
          <CardDescription>
            Each link has one primary address and any number of aliases that
            open the same destination
          </CardDescription>
          <CardAction className="flex flex-wrap justify-end gap-2 max-md:justify-start max-md:mt-2 max-sm:[&>*]:px-2">
            {canWrite && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setImportOpen(true)}
              >
                <Upload />
                Import
              </Button>
            )}
            <Button asChild size="sm" variant="outline">
              <a href="/api/export/links" download>
                <Download />
                Links CSV
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href="/api/export/analytics" download>
                <Download />
                Stats CSV
              </a>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-4 max-sm:px-3">
          {/* Filters */}
          <div className="flex gap-2 items-center max-xl:flex-col">
            <div className="relative flex-1 max-xl:w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                aria-label="Search links"
                placeholder="Search links, aliases or destinations…"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value)
                  setQueryParams((prev) => ({ ...prev, page: 1 }))
                }}
                className="pl-9"
              />
            </div>
            {/* Every control has room for its longest option, so choosing
                one never moves the others. */}
            <div className="grid grid-cols-2 gap-2 max-xl:w-full sm:max-xl:grid-cols-6 xl:flex">
              <Select value={currentSort} onValueChange={handleSortChange}>
                <SelectTrigger
                  aria-label="Sort links"
                  className="w-full max-sm:col-span-2 sm:max-xl:col-span-2 xl:w-44"
                >
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="created_at-desc">Newest First</SelectItem>
                  <SelectItem value="created_at-asc">Oldest First</SelectItem>
                  <SelectItem value="updated_at-desc">
                    Recently Updated
                  </SelectItem>
                  <SelectItem value="click_count-desc">Most Clicks</SelectItem>
                  <SelectItem value="click_count-asc">Least Clicks</SelectItem>
                  <SelectItem value="short_code-asc">Short Code A-Z</SelectItem>
                  <SelectItem value="short_code-desc">
                    Short Code Z-A
                  </SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={qp.bio ?? "all"}
                onValueChange={(value) =>
                  setQueryParams((prev) => ({
                    ...prev,
                    page: 1,
                    bio:
                      value === "included" || value === "excluded"
                        ? value
                        : undefined,
                  }))
                }
              >
                <SelectTrigger
                  aria-label="Filter by Bio usage"
                  className="w-full sm:max-xl:col-span-2 xl:w-32"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All links</SelectItem>
                  <SelectItem value="included">In Bio</SelectItem>
                  <SelectItem value="excluded">Not in Bio</SelectItem>
                </SelectContent>
              </Select>
              <div className="relative sm:max-xl:col-span-2 xl:w-44">
                <Select
                  value={activeTag ?? "__all__"}
                  onValueChange={handleTagFilter}
                  disabled={!allTags.length && !activeTag}
                >
                  <SelectTrigger
                    aria-label="Filter by tag"
                    className={cn(
                      "w-full",
                      // The clear button takes the place of the arrow.
                      activeTag && "[&>svg:last-child]:invisible"
                    )}
                  >
                    <Tag className="size-4" />
                    <SelectValue placeholder="All tags" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">All tags</SelectItem>
                    {allTags.map((tag) => (
                      <SelectItem key={tag} value={tag}>
                        <span
                          className="mr-2 inline-block size-2 rounded-full"
                          style={{ backgroundColor: getTagColor(tag).border }}
                        />
                        {tag}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {activeTag && (
                  <button
                    type="button"
                    className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    onClick={() => handleTagFilter("__all__")}
                    aria-label="Clear tag filter"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              <Toggle
                pressed={qp.customOnly ?? false}
                onPressedChange={handleStarredToggle}
                variant="outline"
                className="data-[state=on]:*:[svg]:fill-yellow-300 data-[state=on]:*:[svg]:stroke-yellow-300 sm:max-xl:col-span-3"
              >
                <Star className="size-4" />
                Starred only
              </Toggle>
              <Toggle
                pressed={qp.brokenOnly ?? false}
                onPressedChange={(brokenOnly) =>
                  setQueryParams((prev) => ({ ...prev, brokenOnly, page: 1 }))
                }
                variant="outline"
                className="sm:max-xl:col-span-3"
              >
                <Unlink className="size-4" />
                Broken only
              </Toggle>
            </div>
          </div>

          {/* Table */}
          {loading ? (
            <div aria-busy="true" className="animate-pulse divide-y">
              <output className="sr-only">Loading…</output>
              {Array.from({ length: qp.limit ?? 10 }, (_, row) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders
                <div key={row} aria-hidden className="flex h-12 items-center">
                  <div className="h-4 w-full rounded-md bg-muted" />
                </div>
              ))}
            </div>
          ) : error && urls.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-6 text-muted-foreground">
              Your links could not be loaded.
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            </div>
          ) : urls.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-6 text-muted-foreground">
              {filtered ? (
                <>
                  No links match these filters.
                  <Button variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                </>
              ) : (
                "No links yet. Create your first one to get started."
              )}
            </div>
          ) : (
            <>
              <div
                aria-busy={updating}
                className={cn("transition-opacity", updating && "opacity-60")}
              >
                {!desktop ? (
                  <div className="flex flex-col gap-3">
                    {urls.map((url) => (
                      <MobileRow key={url.id} url={url} {...rowProps} />
                    ))}
                  </div>
                ) : (
                  <Table className="table-fixed">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">
                          <span className="sr-only">Starred</span>
                        </TableHead>
                        <TableHead className="w-[28%]">Short link</TableHead>
                        <TableHead className="w-[13%]">Tags</TableHead>
                        <TableHead>Destination</TableHead>
                        <TableHead className="w-28">Created</TableHead>
                        <TableHead className="w-20 text-right">
                          Clicks
                        </TableHead>
                        <TableHead className="w-40 text-right">
                          Actions
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {urls.map((url) => (
                        <UrlRecordRow key={url.id} url={url} {...rowProps} />
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>{" "}
              {/* Pagination */}
              {pagination && (
                <PaginationControls
                  {...pagination}
                  onPageChange={handlePageChange}
                  onLimitChange={handleLimitChange}
                />
              )}
            </>
          )}
        </CardContent>
      </Card>

      <ImportLinksDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={refresh}
      />

      <EditUrlDialog
        url={editing}
        onClose={() => setEditing(undefined)}
        onSuccess={() => {
          refresh()
          setEditing(undefined)
        }}
      />

      <DeleteUrlDialog
        url={deleting}
        onClose={() => setDeleting(undefined)}
        onDeleted={() => {
          refresh()
          setDeleting(undefined)
        }}
      />

      <AliasStatsDialog
        open={aliasStatsDialog.open}
        url={aliasStatsDialog.url}
        canWrite={canWrite}
        onClose={() => setAliasStatsDialog({ open: false })}
        onManageAliases={(url) => {
          setAliasStatsDialog({ open: false })
          setEditing(url)
        }}
        onQrCode={(url, aliasCode) => {
          setAliasStatsDialog({ open: false })
          setQrDialog({ open: true, url, aliasCode })
        }}
      />

      <AnalyticsDialog
        open={analyticsDialog.open}
        url={analyticsDialog.url}
        onClose={() => setAnalyticsDialog({ open: false })}
      />

      <QrCodeDialog
        open={qrDialog.open}
        url={qrDialog.url}
        aliasCode={qrDialog.aliasCode}
        onOpenChange={(open) =>
          setQrDialog((prev) => ({
            ...prev,
            open,
            aliasCode: open ? prev.aliasCode : undefined,
          }))
        }
      />
    </>
  )
}
