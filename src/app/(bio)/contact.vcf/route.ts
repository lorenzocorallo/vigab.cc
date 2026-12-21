import { env } from "@/env"
import { getRootBioPageCached } from "@/lib/bio-cache"
import { buildVcard } from "@/lib/vcard"

export const dynamic = "force-dynamic"

export async function GET() {
  const page = (await getRootBioPageCached())?.page
  if (!page?.vcard) return new Response("Not found", { status: 404 })

  return new Response(
    buildVcard(
      page.display_name,
      `https://${env.NEXT_PUBLIC_DOMAIN}`,
      page.vcard
    ),
    {
      headers: {
        "Content-Type": "text/vcard; charset=utf-8",
        "Content-Disposition": 'attachment; filename="contact.vcf"',
        "Cache-Control": "private, no-store",
      },
    }
  )
}
