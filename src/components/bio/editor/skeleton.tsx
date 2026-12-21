const bar = "rounded-md bg-muted"

/** Mirrors the editor layout so the page does not jump when data arrives. */
export function BioEditorSkeleton() {
  return (
    <div
      aria-busy="true"
      className="container mx-auto grid animate-pulse items-start gap-6 p-2 motion-reduce:animate-none sm:p-6 lg:grid-cols-[minmax(360px,2fr)_minmax(0,3fr)]"
    >
      <output className="sr-only">Loading bio…</output>
      <div aria-hidden className="space-y-4 rounded-xl border p-4">
        <div className="flex gap-2">
          <div className={`${bar} h-9 w-28`} />
          <div className={`${bar} h-9 w-20`} />
        </div>
        {["name", "bio", "badge", "lang", "avatar", "alt"].map((field) => (
          <div key={field} className="space-y-1.5">
            <div className={`${bar} h-4 w-24`} />
            <div className={`${bar} h-9`} />
          </div>
        ))}
      </div>
      <div aria-hidden className="space-y-3">
        <div className="flex justify-center gap-2">
          <div className={`${bar} h-9 w-20`} />
          <div className={`${bar} h-9 w-20`} />
          <div className={`${bar} h-9 w-24`} />
        </div>
        <div className="flex h-[75vh] flex-col items-center gap-3 rounded-2xl border p-8">
          <div className="size-24 shrink-0 rounded-full bg-muted" />
          <div className={`${bar} h-6 w-40`} />
          <div className={`${bar} h-4 w-56`} />
          <div className="mt-4 grid w-full max-w-sm grid-cols-2 gap-3">
            <div className={`${bar} col-span-2 h-32`} />
            <div className={`${bar} h-24`} />
            <div className={`${bar} h-24`} />
          </div>
        </div>
      </div>
    </div>
  )
}
