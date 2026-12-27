import Adieu from '../components/Adieu'
import PublicSchema from '../components/PublicSchema'
import { searchVerification } from '../lib/search-verification'
import { publicMetadata } from '../lib/public-pages'

export const metadata = {
  ...publicMetadata('/'),
  verification: searchVerification(process.env.GOOGLE_SITE_VERIFICATION, process.env.NAVER_SITE_VERIFICATION),
}

export default function Page() {
  return <>
    <PublicSchema path="/" />
    <Adieu />
  </>
}
