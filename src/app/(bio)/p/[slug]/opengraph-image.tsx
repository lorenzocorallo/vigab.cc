import { bioImage } from "../../bio-image"

export { contentType, size } from "../../bio-image"
export const dynamic = "force-dynamic"

export default async function OpengraphImage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  return bioImage((await params).slug)
}
