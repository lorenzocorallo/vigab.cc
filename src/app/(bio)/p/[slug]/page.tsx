import {
  PublicBioPage,
  publicMetadata,
  type SearchParams,
} from "../../public-page"

export const dynamic = "force-dynamic"

type Props = {
  params: Promise<{ slug: string }>
  searchParams: SearchParams
}

export async function generateMetadata({ params, searchParams }: Props) {
  return publicMetadata((await params).slug, searchParams)
}

export default async function OtherBioPage({ params, searchParams }: Props) {
  return (
    <PublicBioPage slug={(await params).slug} searchParams={searchParams} />
  )
}
