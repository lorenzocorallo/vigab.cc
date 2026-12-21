import { PublicBioPage, publicMetadata, type SearchParams } from "./public-page"

export const dynamic = "force-dynamic"

type Props = { searchParams: SearchParams }

export function generateMetadata({ searchParams }: Props) {
  return publicMetadata(null, searchParams)
}

export default function HomePage({ searchParams }: Props) {
  return <PublicBioPage slug={null} searchParams={searchParams} />
}
