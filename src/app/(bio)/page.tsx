import { bioMetadata, PublicBioPage, type SearchParams } from "./public-page"

export const dynamic = "force-dynamic"

type Props = { searchParams: SearchParams }

export function generateMetadata({ searchParams }: Props) {
  return bioMetadata(null, searchParams)
}

export default function HomePage({ searchParams }: Props) {
  return <PublicBioPage slug={null} searchParams={searchParams} />
}
