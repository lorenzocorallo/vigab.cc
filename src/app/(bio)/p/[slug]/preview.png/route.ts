import { bioImage } from "../../../bio-image"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  return bioImage((await params).slug, request)
}
