import { HttpError, info, parseMints, rateLimit } from '../lib/cg.ts'

export default async function handler(req: any, res: any) {
  try {
    rateLimit('info:' + String(req.headers['x-forwarded-for'] ?? 'local').split(',')[0], 10)
    const mints = parseMints(new URL(req.url, 'http://x').searchParams.get('mints'), 10)
    const out: Record<string, unknown> = {}
    for (const m of mints) out[m] = await info(m)
    res.setHeader('cache-control', 's-maxage=86400, stale-while-revalidate=86400')
    res.status(200).json({ source: 'CoinGecko', network: 'solana', fetchedAt: new Date().toISOString(), tokens: out })
  } catch (e: any) {
    res.status(e instanceof HttpError ? e.status : 500).json({ error: e instanceof HttpError ? e.message : 'server error' })
  }
}
