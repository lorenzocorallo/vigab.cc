import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useDomain } from "@/components/domain-provider"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { bioContract } from "@/lib/bio-contract"
import { bioSlugSchema } from "@/lib/validations"
import { request } from "./api"
import { Field } from "./fields"

const MAIN = "/"
const pagesKey = ["bio-pages"]
export type PageStep = "create" | "rename" | "delete"

/** Picks which page to edit. The toolbar menu adds, renames and deletes. */
export function Pages({
  slug,
  dirty,
  step,
  setStep,
  go,
}: {
  slug: string | null
  /** Leaving now would lose changes. */
  dirty: boolean
  step: PageStep | null
  setStep: (step: PageStep | null) => void
  go: (slug: string | null) => void
}) {
  const { data: pages } = useQuery({
    queryKey: pagesKey,
    queryFn: async () =>
      bioContract.listPages.responses[200].parse(await request("bio/pages")),
  })
  const others = pages?.filter((page) => page.slug !== null) ?? []

  return (
    <div
      className="min-w-0 max-sm:flex-1"
      title={dirty ? "Save or undo your changes first" : undefined}
    >
      <Select
        disabled={dirty}
        value={slug ?? MAIN}
        onValueChange={(value) => go(value === MAIN ? null : value)}
      >
        <SelectTrigger aria-label="Page to edit" className="w-44 max-sm:w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={MAIN}>Main page</SelectItem>
          {others.map((page) => (
            <SelectItem key={page.id} value={page.slug ?? ""}>
              /{page.slug}
              <span className="ml-2 text-xs text-muted-foreground">
                {page.is_published ? `${page.views} views` : "Draft"}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Dialog open={step !== null} onOpenChange={() => setStep(null)}>
        <DialogContent className="sm:max-w-md">
          {step && (
            <PageForm
              step={step}
              slug={slug}
              done={(next) => {
                setStep(null)
                go(next)
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

const texts = {
  create: [
    "New page",
    "It starts as a draft, with your profile and look but no blocks.",
    "Create page",
  ],
  rename: ["Change address", "The old address stops working.", "Change"],
  delete: [
    "Delete this page?",
    "Its blocks are deleted too. This cannot be undone.",
    "Delete page",
  ],
} as const

function PageForm({
  step,
  slug,
  done,
}: {
  step: PageStep
  slug: string | null
  done: (slug: string | null) => void
}) {
  const client = useQueryClient()
  const domain = useDomain()
  const [typed, setTyped] = useState(step === "rename" ? (slug ?? "") : "")
  const checked = bioSlugSchema.safeParse(typed)
  const [title, description, action] = texts[step]
  const path = `bio/pages/${encodeURIComponent(slug ?? "")}`

  const submit = useMutation({
    mutationFn: async () => {
      if (step === "create") await request("bio/pages", "POST", { slug: typed })
      else if (step === "rename") await request(path, "PATCH", { slug: typed })
      else await request(path, "DELETE")
    },
    onSuccess: async () => {
      // Deleting a page can remove links from the "In Bio" filter.
      if (step === "delete")
        void client.invalidateQueries({ queryKey: ["urls"] })
      await client.invalidateQueries({ queryKey: pagesKey })
      done(step === "delete" ? null : typed)
    },
    onError: (error) => toast.error(error.message),
  })

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (step === "delete" || checked.success) submit.mutate()
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {step !== "delete" && (
        <Field
          label="Address"
          hint={
            typed && !checked.success
              ? checked.error.issues[0].message
              : `${domain}/${typed || "cv"} opens the page.`
          }
        >
          {(id) => (
            <Input
              id={id}
              autoFocus
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={25}
              placeholder="cv"
              value={typed}
              onChange={(e) => setTyped(e.target.value.trim())}
            />
          )}
        </Field>
      )}
      <Button
        type="submit"
        className="w-full"
        variant={step === "delete" ? "destructive" : "default"}
        disabled={submit.isPending || (step !== "delete" && !checked.success)}
      >
        {submit.isPending && <Loader2 className="animate-spin" />}
        {action}
      </Button>
    </form>
  )
}
