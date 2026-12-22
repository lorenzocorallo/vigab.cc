import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { IconButton } from "@/components/icon-button"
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
import { env } from "@/env"
import { bioContract } from "@/lib/bio-contract"
import { bioSlugSchema } from "@/lib/validations"
import { request } from "./api"
import { Field } from "./fields"

const MAIN = "/"
const pagesKey = ["bio-pages"]
type Step = "create" | "rename" | "delete"

/** Pick which page to edit, and add, rename or delete the others. */
export function Pages({
  slug,
  dirty,
  writeBio,
  go,
}: {
  slug: string | null
  /** Leaving now would lose changes. */
  dirty: boolean
  writeBio: boolean
  go: (slug: string | null) => void
}) {
  const [step, setStep] = useState<Step | null>(null)
  const { data: pages } = useQuery({
    queryKey: pagesKey,
    queryFn: async () =>
      bioContract.listPages.responses[200].parse(await request("bio/pages")),
  })
  const others = pages?.filter((page) => page.slug !== null) ?? []

  return (
    <div
      className="flex min-w-0 items-center gap-2 max-sm:w-full"
      title={dirty ? "Save or undo your changes first" : undefined}
    >
      <Select
        disabled={dirty}
        value={slug ?? MAIN}
        onValueChange={(value) => go(value === MAIN ? null : value)}
      >
        <SelectTrigger aria-label="Page to edit" className="w-44 max-sm:flex-1">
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
      {writeBio && (
        <>
          <IconButton
            variant="outline"
            size="icon"
            label="New page"
            disabled={dirty || !pages?.length}
            onClick={() => setStep("create")}
          >
            <Plus />
          </IconButton>
          {/* The main page has neither; they stay so that nothing moves. */}
          <IconButton
            variant="outline"
            size="icon"
            label="Change the address of this page"
            disabled={dirty || !slug}
            onClick={() => setStep("rename")}
          >
            <Pencil />
          </IconButton>
          <IconButton
            variant="outline"
            size="icon"
            label="Delete this page"
            disabled={!slug}
            onClick={() => setStep("delete")}
          >
            <Trash2 />
          </IconButton>
        </>
      )}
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
  step: Step
  slug: string | null
  done: (slug: string | null) => void
}) {
  const client = useQueryClient()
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
              : `${env.NEXT_PUBLIC_DOMAIN}/${typed || "cv"} opens the page.`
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
