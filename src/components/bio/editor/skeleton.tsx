/** The card and its two columns, shared so nothing jumps when data arrives.
 *  On large screens it fills what the header leaves free. */
export const editorFrame =
  "flex flex-col gap-4 rounded-xl border bg-card p-3 shadow-sm sm:p-6 lg:h-[max(38rem,calc(100dvh-7.75rem))]"
export const editorColumns =
  "grid min-h-0 flex-1 gap-6 lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)]"

const bar = "rounded-md bg-muted"

/** Mirrors the editor layout so the page does not jump when data arrives. */
export function BioEditorSkeleton() {
  return (
    <div
      aria-busy="true"
      className={`${editorFrame} animate-pulse motion-reduce:animate-none`}
    >
      <output className="sr-only">Loading bio…</output>
      <div aria-hidden className="flex justify-between gap-2">
        <div className={`${bar} h-9 w-80`} />
        <div className={`${bar} h-9 w-72`} />
      </div>
      <div aria-hidden className={editorColumns}>
        <div className="space-y-4 overflow-hidden">
          <div className={`${bar} h-9`} />
          <div className={`${bar} h-36 rounded-lg`} />
          <div className={`${bar} h-9`} />
          <div className="space-y-2">
            {["first", "second", "third", "fourth"].map((row) => (
              <div
                key={row}
                className="flex h-14 items-center gap-3 rounded-lg border px-3"
              >
                <div className={`${bar} size-9`} />
                <div className="flex-1 space-y-1.5">
                  <div className={`${bar} h-4 w-1/2`} />
                  <div className={`${bar} h-3 w-1/3`} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex min-h-0 flex-col gap-3 border-l pl-6 max-lg:hidden">
          <div className={`${bar} h-9 w-52`} />
          <div className="mx-auto flex min-h-0 w-full max-w-[300px] flex-1 flex-col items-center gap-3 rounded-[3rem] border p-8">
            <div className="size-24 shrink-0 rounded-full bg-muted" />
            <div className={`${bar} h-6 w-40`} />
            <div className={`${bar} mt-4 h-32 w-full`} />
            <div className={`${bar} h-24 w-full`} />
          </div>
        </div>
      </div>
    </div>
  )
}
