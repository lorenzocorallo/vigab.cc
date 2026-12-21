import { Button } from "./ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip"

/** Icon-only button whose label is both its tooltip and accessible name. */
export function IconButton({
  label,
  ...props
}: { label: string } & Omit<
  React.ComponentProps<typeof Button>,
  "aria-label" | "title"
>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          {...props}
        />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
