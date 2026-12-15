// A dead or fading token's Coingecko price history, read on tap through the proxy: how far it fell from its peak.
import { PROXY_URL } from './market.ts'

export type History = { pool: string; dex: string | null; days: number; peakUsd: number; peakAt: string; lastUsd: number; lastAt: string; dropPct: number }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const usd = (n: number) => (n >= 1 ? `$${n.toFixed(2)}` : `$${Number(n.toPrecision(3))}`)
const date = (iso: string) => { const [, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]}` }

export function historyLine(h: History | null, today = new Date().toISOString().slice(0, 10)) {
  if (!h) return 'Coingecko has no price history for it: no pool has traded it'
  // Say when it last traded only when that was more than two days ago.
  const stale = Date.parse(today) - Date.parse(h.lastAt) > 2 * 86_400_000 ? `, last traded ${date(h.lastAt)}` : ''
  if (h.dropPct < 0.05) return `Coingecko: at its high of ${usd(h.peakUsd)}${stale}`
  return `Coingecko: down ${h.dropPct.toFixed(1)}% from its high of ${usd(h.peakUsd)} on ${date(h.peakAt)}${stale}`
}

export async function fetchHistory(mint: string, proxy = PROXY_URL): Promise<History | null> {
  const r = await fetch(`${proxy}/api/history?mint=${encodeURIComponent(mint)}`)
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.error ?? `price history unavailable (${r.status})`)
  return body.history ?? null
}
