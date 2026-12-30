// Independent RPC service. Its environment contains SITE and four public
// highlights. No request, account, credential, database or outgoing URL.
import { WorkerEntrypoint } from 'cloudflare:workers'

const sites = ['adieu','school','closet','countdown','shore']
async function read(env, id) {
  let timer
  try {
    const value = await Promise.race([
      env['PEER_'+id.toUpperCase()].highlight(),
      new Promise(resolve => { timer = setTimeout(()=>resolve(null), 1500) }),
    ])
    if (value?.id !== id || typeof value.detail !== 'string' || !value.detail.trim()
        || value.detail.length > 90 || /[\u0000-\u001f\u007f]/.test(value.detail)) return null
    const item = {id, detail:value.detail}
    if (id === 'closet' && typeof value.outfit === 'string' && /^[a-z]{1,24}$/.test(value.outfit))
      item.outfit = value.outfit
    return item
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export class PublicDirectory extends WorkerEntrypoint {
  async list() {
    const site = this.env.SITE
    if (!sites.includes(site)) throw Error('Unknown directory owner')
    const items = await Promise.all(sites.filter(id=>id!==site).map(id=>read(this.env,id)))
    return {version:1,site,items:items.filter(Boolean)}
  }
}

// No web route. An accidental HTTP binding must not expose RPC data.
export default { fetch() { return new Response(null,{status:404}) } }
