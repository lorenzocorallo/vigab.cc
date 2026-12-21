import { bioImage } from "../../../bio-image"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const lang = new URL(request.url).searchParams.get("lang")
  return bioImage((await params).slug, lang)
}
