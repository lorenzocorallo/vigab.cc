import { X } from "lucide-react"
import { cn, getTagColor } from "@/lib/utils"

/** A tag, always shown as #name so it cannot be mistaken for an alias. */
export function TagChip({
  tag,
  onClick,
  onRemove,
}: {
  tag: string
  onClick?: () => void
  onRemove?: () => void
}) {
  const { border } = getTagColor(tag)
  const style = {
    color: border,
    backgroundColor: `${border}1a`,
    borderColor: `${border}40`,
  }
  const className =
    "inline-flex max-w-40 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium"
  const label = <span className="truncate">#{tag}</span>

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        style={style}
        title={`Show links tagged #${tag}`}
        className={cn(
          className,
          "transition-opacity hover:opacity-75 focus-visible:outline-2"
        )}
      >
        {label}
      </button>
    )
  }
  return (
    <span style={style} className={className} title={`#${tag}`}>
      {label}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove tag ${tag}`}
          className="-mr-1 rounded-full p-0.5 hover:opacity-70 focus-visible:outline-2"
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  )
}
