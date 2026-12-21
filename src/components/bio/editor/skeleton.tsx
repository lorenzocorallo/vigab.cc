const bar = "rounded-md bg-muted"

/** Mirrors the editor layout so the page does not jump when data arrives. */
export function BioEditorSkeleton() {
  return (
    <div
      aria-busy="true"
      className="container mx-auto flex animate-pulse flex-col gap-4 px-3 pt-4 pb-4 motion-reduce:animate-none sm:px-6 lg:h-[calc(100dvh-4rem)]"
    >
      <output className="sr-only">Loading bio…</output>
      <div aria-hidden className="flex justify-between border-b pb-2">
        <div className={`${bar} h-8 w-40`} />
        <div className={`${bar} h-8 w-32`} />
      </div>
      <div
        aria-hidden
        className="grid min-h-0 flex-1 gap-6 lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)]"
      >
        <div className="space-y-4">
          <div className={`${bar} h-9`} />
          <div className={`${bar} h-28 rounded-xl`} />
          <div className={`${bar} h-10 rounded-full`} />
          {["first", "second", "third", "fourth"].map((row) => (
            <div
              key={row}
              className="flex items-center gap-3 rounded-lg border p-3"
            >
              <div className={`${bar} size-8`} />
              <div className="flex-1 space-y-1.5">
                <div className={`${bar} h-4 w-1/2`} />
                <div className={`${bar} h-3 w-1/3`} />
              </div>
            </div>
          ))}
        </div>
        <div className="flex min-h-0 flex-col items-center gap-3 max-lg:hidden">
          <div className={`${bar} h-8 w-64`} />
          <div className="flex min-h-0 w-full max-w-[340px] flex-1 flex-col items-center gap-3 rounded-[3rem] border p-8">
            <div className="size-24 shrink-0 rounded-full bg-muted" />
            <div className={`${bar} h-6 w-40`} />
            <div className={`${bar} h-4 w-56`} />
            <div className={`${bar} mt-4 h-32 w-full`} />
            <div className={`${bar} h-24 w-full`} />
          </div>
        </div>
      </div>
    </div>
  )
}
