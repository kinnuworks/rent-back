// Calls Coingecko's onchain API with the key held on the server. The key never reaches the app.
// No key means a loud error, never a silent switch to another source.

export const SOLANA = 'solana'

export function cgBase(env: Record<string, string | undefined> = process.env) {
  const key = env.COINGECKO_API_KEY
  if (!key) throw new HttpError(503, 'COINGECKO_API_KEY is not set on the server')
  const pro = env.COINGECKO_PLAN === 'pro'
  return {
    url: pro ? 'https://pro-api.coingecko.com/api/v3/onchain' : 'https://api.coingecko.com/api/v3/onchain',
    headers: { accept: 'application/json', [pro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key']: key },
  }
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
export function parseMints(q: string | null | undefined, max = 90): string[] {
  const mints = [...new Set((q ?? '').split(',').map((s) => s.trim()).filter(Boolean))]
  if (!mints.length) throw new HttpError(400, 'mints is required')
  if (mints.length > max) throw new HttpError(400, `at most ${max} mints per call`)
  for (const m of mints) if (!MINT.test(m)) throw new HttpError(400, `not a Solana address: ${m.slice(0, 50)}`)
  return mints
}

export type MarketRow = {
  symbol: string; name: string; imageUrl: string | null; priceUsd: number | null
  liquidityUsd: number | null; volume24hUsd: number | null; coingeckoId: string | null
}

// A figure Coingecko leaves out stays null: the app keeps a token it can't value, never reads a gap as $0 and burns it.
const num = (v: unknown) => { if (typeof v !== 'number' && (typeof v !== 'string' || v.trim() === '')) return null; const n = Number(v); return Number.isFinite(n) ? n : null }

export function mapMulti(json: any): Record<string, MarketRow> {
  const out: Record<string, MarketRow> = {}
  for (const t of json?.data ?? []) {
    const a = t.attributes
    out[a.address] = {
      symbol: a.symbol, name: a.name, imageUrl: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null,
      priceUsd: num(a.price_usd), liquidityUsd: num(a.total_reserve_in_usd), volume24hUsd: num(a.volume_usd?.h24),
      coingeckoId: a.coingecko_coin_id ?? null,
    }
  }
  return out
}

export type InfoRow = {
  honeypot: 'yes' | 'no' | 'unknown'; gtScore: number | null; mintAuthority: boolean; freezeAuthority: boolean
  holders: number | null; top10Pct: number | null
}

export function mapInfo(json: any): InfoRow {
  const a = json?.data?.attributes ?? {}
  const hp = a.is_honeypot === true || a.is_honeypot === 'yes' ? 'yes' : a.is_honeypot === false || a.is_honeypot === 'no' ? 'no' : 'unknown'
  return {
    honeypot: hp, gtScore: a.gt_score == null ? null : Number(a.gt_score),
    mintAuthority: a.mint_authority === 'yes' || (typeof a.mint_authority === 'string' && a.mint_authority.length > 30),
    freezeAuthority: a.freeze_authority === 'yes' || (typeof a.freeze_authority === 'string' && a.freeze_authority.length > 30),
    holders: a.holders?.count ?? null,
    top10Pct: a.holders?.distribution_percentage?.top_10 == null ? null : Number(a.holders.distribution_percentage.top_10),
  }
}

// One budget for all callers of this instance. The Demo key allows 100 calls a minute and 10,000 credits a month (6,510 left on 15 Dec, to last
// through judging), so no caller, or crowd of callers, can spend more than this through us.
export const PER_MINUTE = 50; const PER_DAY = Number(process.env.CG_DAILY_BUDGET ?? 600)
let minute = { n: 0, t: 0 }, day = { n: 0, t: 0 }
export function budget(now = Date.now()) {
  if (now - minute.t > 60_000) minute = { n: 0, t: now }
  if (now - day.t > 86_400_000) day = { n: 0, t: now }
  if (minute.n >= PER_MINUTE) throw new HttpError(503, 'Coingecko is busy for us right now, try again in a minute')
  if (day.n >= PER_DAY) throw new HttpError(503, 'our Coingecko budget for today is used up')
  minute.n++; day.n++
}

// Answers cached per token, so repeat scans and reordered lists cost nothing. Grading a dead token needs no
// fresher price than 15 minutes; honeypot and authority flags change rarely, so a day.
export const MARKET_TTL = 15 * 60_000, INFO_TTL = 24 * 3_600_000
const cache = new Map<string, { v: unknown; t: number }>()
function cached<T>(key: string, ttl: number, now = Date.now()): { hit: boolean; v?: T } {
  const c = cache.get(key)
  return c && now - c.t < ttl ? { hit: true, v: c.v as T } : { hit: false }
}
export function _resetForTests() { cache.clear(); minute = { n: 0, t: 0 }; day = { n: 0, t: 0 } }

export async function cgGet(path: string, env = process.env): Promise<any> {
  const { url, headers } = cgBase(env)
  budget()
  const r = await fetch(url + path, { headers })
  if (r.status === 429) throw new HttpError(429, 'Coingecko rate limit, try again in a minute')
  if (!r.ok) throw new HttpError(502, `Coingecko answered ${r.status}`)
  return r.json()
}

export async function market(mints: string[], env = process.env) {
  const out: Record<string, MarketRow> = {}
  const missing: string[] = []
  for (const m of mints) {
    const c = cached<MarketRow | null>('m:' + m, MARKET_TTL)
    if (!c.hit) missing.push(m)
    else if (c.v) out[m] = c.v
  }
  const sorted = [...missing].sort()
  for (let i = 0; i < sorted.length; i += 30) {
    const part = sorted.slice(i, i + 30)
    const got = mapMulti(await cgGet(`/networks/${SOLANA}/tokens/multi/${part.join(',')}`, env))
    const now = Date.now()
    for (const m of part) { cache.set('m:' + m, { v: got[m] ?? null, t: now }); if (got[m]) out[m] = got[m] }
  }
  return out
}

export async function info(mint: string, env = process.env) {
  const c = cached<InfoRow>('i:' + mint, INFO_TTL)
  if (c.hit) return c.v!
  const v = mapInfo(await cgGet(`/networks/${SOLANA}/tokens/${mint}/info`, env))
  cache.set('i:' + mint, { v, t: Date.now() })
  return v
}

// A small per-IP limit so nobody can drain the key's monthly credits through us.
const hits = new Map<string, { n: number; t: number }>()
// The caller's IP for rate limits. Vercel sets x-real-ip and x-vercel-forwarded-for itself; the first
// x-forwarded-for value can be anything the caller sends, so it is never used. Locally the last hop stands in.
export function clientIp(req: { headers: Record<string, unknown> }) {
  const h = (k: string) => { const v = req.headers[k]; return typeof v === 'string' && v.trim() ? v : undefined }
  const pick = h('x-real-ip') ?? h('x-vercel-forwarded-for') ?? h('x-forwarded-for')?.split(',').at(-1)
  return pick?.trim() || 'local'
}

export function rateLimit(ip: string, perMinute = 30, now = Date.now()) {
  const h = hits.get(ip)
  if (!h || now - h.t > 60_000) { hits.set(ip, { n: 1, t: now }); return }
  if (++h.n > perMinute) throw new HttpError(429, 'too many requests, try again in a minute')
}
