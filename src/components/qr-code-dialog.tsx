"use client"

import { Download } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import {
  getDefaultQrOptions,
  isScannable,
  QR_OPTIONS,
  type QrOptionKey,
  type QrOptions,
  qrColors,
} from "@/lib/qr-config"
import type { UrlRecord } from "@/lib/schemas"
import { makeAliasUrl, makeShortUrl } from "@/lib/utils"
import { useDomain } from "./domain-provider"
import { QrCode, qrSvg } from "./qr-code"
import { Button } from "./ui/button"
import { ColorPicker } from "./ui/color-picker"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog"
import { Label } from "./ui/label"
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs"

export interface QrCodeDialogProps {
  open: boolean
  url?: UrlRecord
  aliasCode?: string
  onOpenChange: (open: boolean) => void
}

export function QrCodeDialog({
  open,
  url,
  aliasCode,
  onOpenChange,
}: QrCodeDialogProps) {
  const domain = useDomain()
  const [options, setOptions] = useState<QrOptions>(getDefaultQrOptions())
  const [imageData, setImageData] = useState<Blob | null>(null)

  const shortCode = url?.short_code
  // biome-ignore lint/correctness/useExhaustiveDependencies: aliasCode and shortCode are trigger deps — not read in the body but used to clear stale image when the target URL changes
  useEffect(() => {
    setImageData(null)
  }, [aliasCode, shortCode])

  const downloadUrl = useMemo(() => {
    if (imageData) {
      return URL.createObjectURL(imageData)
    }
    return null
  }, [imageData])

  const downloadSvg = async (data: string, name: string) => {
    try {
      const href = URL.createObjectURL(await qrSvg(data, options))
      Object.assign(document.createElement("a"), {
        href,
        download: name,
      }).click()
      setTimeout(() => URL.revokeObjectURL(href), 10_000)
    } catch {
      toast.error("Failed to create the SVG")
    }
  }

  const handleOptionChange = <K extends QrOptionKey>(
    key: K,
    value: QrOptions[K]
  ) => {
    setOptions((prev) => ({
      ...prev,
      [key]: value,
    }))
  }

  if (!url) return null
  const targetCode = aliasCode ?? url.short_code
  const shortUrl = aliasCode
    ? makeAliasUrl(domain, aliasCode)
    : makeShortUrl(domain, url)
  // Lets the analytics tell scans from clicks; the redirect drops it.
  const qrUrl = `${shortUrl}?src=qr`
  const { color, background } = qrColors(options)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="md:max-w-3xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Generate QR Code</DialogTitle>
          <DialogDescription>
            Create a QR code for{" "}
            <span className="font-mono text-foreground whitespace-nowrap">
              {shortUrl}
            </span>
            {aliasCode && (
              <span className="ml-1 text-muted-foreground">(alias)</span>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col md:flex-row gap-6 p-4">
          {/* Options Panel */}
          <div className="flex flex-col flex-1 space-y-6">
            <h3 className="font-semibold text-sm text-muted-foreground">
              Options
            </h3>

            {Object.entries(QR_OPTIONS).map(([key, config]) => (
              <div key={key} className="flex flex-col space-y-2">
                <div className="text-sm font-medium">{config.label}</div>
                <Tabs
                  value={options[key as QrOptionKey]}
                  onValueChange={(value) =>
                    handleOptionChange(
                      key as QrOptionKey,
                      value as QrOptions[QrOptionKey]
                    )
                  }
                >
                  <TabsList>
                    {config.options.map((option) => (
                      <TabsTrigger
                        key={option}
                        value={option}
                        className="capitalize"
                      >
                        {option}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                {config.description?.map((desc, idx) => (
                  <p
                    // biome-ignore lint/suspicious/noArrayIndexKey: config description is static
                    key={idx}
                    className="text-xs text-muted-foreground leading-snug opacity-70"
                  >
                    {desc}
                  </p>
                ))}
              </div>
            ))}

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-end gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="qr-color">Code color</Label>
                  <ColorPicker
                    id="qr-color"
                    label="Code color"
                    value={color}
                    onChange={(color) =>
                      setOptions((prev) => ({ ...prev, color }))
                    }
                    className="w-20"
                  />
                </div>
                {options.background === "color" && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="qr-background">Background color</Label>
                    <ColorPicker
                      id="qr-background"
                      label="Background color"
                      value={options.backgroundColor}
                      onChange={(backgroundColor) =>
                        setOptions((prev) => ({ ...prev, backgroundColor }))
                      }
                      className="w-20"
                    />
                  </div>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!options.color}
                  onClick={() => setOptions({ ...options, color: null })}
                >
                  Reset color
                </Button>
              </div>
              {!isScannable(color, background) && (
                <p className="text-xs text-destructive" aria-live="polite">
                  Many phones may not read these colors. Use a dark code on a
                  light background.
                </p>
              )}
            </div>
          </div>

          {/* Preview Panel */}
          <div className="flex flex-col items-center space-y-4">
            <div className="space-y-2 text-center w-full">
              <h3 className="font-semibold text-sm text-muted-foreground">
                Preview
              </h3>
              <QrCode
                url={qrUrl}
                options={options}
                size={1024}
                onImageData={setImageData}
                className="max-md:w-[150px] max-md:h-[150px] md:w-[300px] md:h-[300px]"
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => downloadSvg(qrUrl, `polinet-qr-${targetCode}.svg`)}
          >
            <Download className="h-4 w-4" />
            Download SVG
          </Button>
          {downloadUrl ? (
            <Button asChild className="w-full sm:w-auto">
              <a href={downloadUrl} download={`qr-${targetCode}.png`}>
                <Download className="h-4 w-4" />
                Download PNG
              </a>
            </Button>
          ) : (
            <Button className="w-full sm:w-auto" disabled>
              <Download className="h-4 w-4" />
              Download PNG
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
