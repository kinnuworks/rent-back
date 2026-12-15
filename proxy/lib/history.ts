// A token's price history from Coingecko onchain data: its deepest pool's daily candles, summed up as peak, today and the drop.
// Token-level OHLCV needs a paid plan, so this reads the pool OHLCV the Demo key allows: two calls per token, cached an hour.
import { cgGet, HttpError, parseMints } from './cg.ts'

export type History = { pool: string; dex: string | null; days: number; peakUsd: number; peakAt: string; lastUsd: number; lastAt: string; dropPct: number }

/** Daily candles [time, open, high, low, close, volume], any order, to peak / today / drop. Null when nothing traded. */
export function summarize(list: number[][]): Omit<History, 'pool' | 'dex'> | null {
  const c = list.filter((r) => Array.isArray(r) && Number(r[2]) > 0 && Number(r[4]) > 0).sort((a, b) => a[0] - b[0])
  if (!c.length) return null
  const peak = c.reduce((p, r) => (Number(r[2]) > Number(p[2]) ? r : p))
  const peakUsd = Number(peak[2]), lastUsd = Number(c[c.length - 1][4])
  const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10)
  return { days: c.length, peakUsd, peakAt: day(peak[0]), lastUsd, lastAt: day(c[c.length - 1][0]),
    dropPct: Math.round(Math.max(0, 1 - lastUsd / peakUsd) * 10000) / 100 }
}

const cache = new Map<string, { v: History | null; t: number }>()

export async function history(mint: string, env = process.env): Promise<History | null> {
  const [m] = parseMints(mint, 1)
  const hit = cache.get(m)
  if (hit && Date.now() - hit.t < 3_600_000) return hit.v
  const pools: any[] = (await cgGet(`/networks/solana/tokens/${m}/pools?page=1`, env))?.data ?? []
  const best = pools.sort((a, b) => Number(b.attributes?.reserve_in_usd ?? 0) - Number(a.attributes?.reserve_in_usd ?? 0))[0]
  let v: History | null = null
  if (best?.attributes?.address) {
    const pool = String(best.attributes.address)
    const o = await cgGet(`/networks/solana/pools/${pool}/ohlcv/day?limit=180&currency=usd&token=${m}`, env)
    const s = summarize(o?.data?.attributes?.ohlcv_list ?? [])
    v = s ? { pool, dex: best.relationships?.dex?.data?.id ?? null, ...s } : null
  }
  cache.set(m, { v, t: Date.now() })
  return v
}
export { HttpError }
