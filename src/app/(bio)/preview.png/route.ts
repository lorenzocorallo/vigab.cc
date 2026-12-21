import { bioImage } from "../bio-image"

export function GET(request: Request) {
  return bioImage(null, new URL(request.url).searchParams.get("lang"))
}
