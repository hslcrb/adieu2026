import PublicSchema from '../../components/PublicSchema'
import { publicMetadata } from '../../lib/public-pages'
import Studio from './Studio'
export const metadata = publicMetadata('/design-system')
export default function Page() {
  return <><PublicSchema path="/design-system" /><Studio /></>
}
