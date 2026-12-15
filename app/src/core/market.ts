// Coingecko data through our proxy (the key lives on the server, never in the app).
import type { Holding, Market } from './grade.ts'

export const PROXY_URL = process.env.EXPO_PUBLIC_PROXY_URL ?? 'https://rent-back-proxy.vercel.app'

type Row = { symbol: string; name: string; imageUrl: string | null; priceUsd: number; liquidityUsd: number; volume24hUsd: number }
type Info = { honeypot: 'yes' | 'no' | 'unknown'; gtScore: number | null; mintAuthority: boolean; freezeAuthority: boolean }


export const EMPTY_NAMES = 60

export type MarketWithImage = Market & { imageUrl: string | null }

export async function marketFor(holdings: Holding[], proxy = PROXY_URL): Promise<Record<string, MarketWithImage>> {
  // Held tokens always get Coingecko data; empty accounts get a name and logo for up to EMPTY_NAMES of them (each 30
  // mints cost one API credit, and a bot wallet can hold thousands of empty accounts). Sorted, so the same wallet
  // asks with the same URL and the proxy's CDN cache answers repeats for free.
  const held = new Set(holdings.filter((h) => h.rawAmount !== '0').map((h) => h.mint))
  const empties = [...new Set(holdings.filter((h) => h.rawAmount === '0').map((h) => h.mint))].filter((m) => !held.has(m)).sort().slice(0, EMPTY_NAMES)
  const mints = [...[...held].sort(), ...empties]
  const rows: Record<string, Row> = {}
  for (let i = 0; i < mints.length; i += 90) Object.assign(rows, await getFrom(proxy, `/api/market?mints=${mints.slice(i, i + 90).join(',')}`))
  // The honeypot and authority checks cost one call per token, so they run on the tokens that show a price.
  const priced = mints.filter((m) => held.has(m) && rows[m] && rows[m].priceUsd > 0).slice(0, 30).sort()
  const infos: Record<string, Info> = {}
  for (let i = 0; i < priced.length; i += 10) Object.assign(infos, await getFrom(proxy, `/api/info?mints=${priced.slice(i, i + 10).join(',')}`))
  const out: Record<string, MarketWithImage> = {}
  for (const [mint, r] of Object.entries(rows)) {
    const f = infos[mint]
    out[mint] = { ...r, honeypot: f?.honeypot ?? 'unknown', gtScore: f?.gtScore ?? null, freezeAuthority: f?.freezeAuthority ?? false, mintAuthority: f?.mintAuthority ?? false }
  }
  return out
}

async function getFrom(proxy: string, path: string) {
  const r = await fetch(proxy + path)
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`Coingecko data unavailable: ${j.error ?? r.status}`)
  return j.tokens
}


/** SOL's USD price from Coingecko onchain data (the wrapped SOL token), the yardstick for swap quotes. */
export async function solUsd(proxy = PROXY_URL): Promise<number> {
  const rows = await getFrom(proxy, `/api/market?mints=So11111111111111111111111111111111111111112`)
  const p = rows?.So11111111111111111111111111111111111111112?.priceUsd
  if (!p) throw new Error('Coingecko data unavailable: no SOL price')
  return p
}
