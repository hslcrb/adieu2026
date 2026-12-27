import Adieu from '../components/Adieu'
import PublicSchema from '../components/PublicSchema'
import { publicMetadata } from '../lib/public-pages'

export const metadata = publicMetadata('/')

export default function Page() {
  return <>
    <PublicSchema path="/" />
    <Adieu />
  </>
}
