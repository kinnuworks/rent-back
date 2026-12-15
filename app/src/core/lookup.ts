// What the lookup box accepts: a Solana wallet address, or a Seeker .skr name (resolved on mainnet by the proxy).
import { PROXY_URL } from './market.ts'

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const LABEL = /^[a-z0-9][a-z0-9_-]{0,62}$/

export function parseLookup(input: string): { address: string } | { skr: string } | null {
  const s = input.trim()
  if (ADDRESS.test(s)) return { address: s }
  // Address-length text with no dot is a mistyped address, not a name.
  if (s.length >= 32 && !s.includes('.')) return null
  const n = s.toLowerCase().replace(/\.skr$/, '')
  return LABEL.test(n) ? { skr: `${n}.skr` } : null
}

/** The wallet to read, and the .skr name it came from (null for a typed address). */
export async function resolveLookup(input: string, proxy = PROXY_URL): Promise<{ address: string; name: string | null }> {
  const p = parseLookup(input)
  if (!p) throw new Error(input.trim().length >= 32 && !input.includes('.') ? 'That is not a valid wallet address: check it for typos.' : 'Type a wallet address or a .skr name.')
  if ('address' in p) return { address: p.address, name: null }
  const r = await fetch(`${proxy}/api/skr?name=${encodeURIComponent(p.skr)}`)
  if (r.status === 404) throw new Error(`No wallet holds ${p.skr}.`)
  const body = await r.json().catch(() => ({}))
  if (!r.ok || typeof body.owner !== 'string' || !ADDRESS.test(body.owner)) throw new Error(`Could not look up ${p.skr}: ${body.error ?? r.status}`)
  return { address: body.owner, name: p.skr }
}
