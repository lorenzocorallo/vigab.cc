import { bioImage } from "./bio-image"

export { contentType, size } from "./bio-image"
export const dynamic = "force-dynamic"

export default function OpengraphImage() {
  return bioImage(null)
}
