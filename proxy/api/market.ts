import { HttpError, market, parseMints, rateLimit } from '../lib/cg.ts'

export default async function handler(req: any, res: any) {
  try {
    rateLimit(String(req.headers['x-forwarded-for'] ?? 'local').split(',')[0])
    const mints = parseMints(new URL(req.url, 'http://x').searchParams.get('mints'))
    const tokens = await market(mints)
    res.setHeader('cache-control', 's-maxage=900, stale-while-revalidate=3600')
    res.status(200).json({ source: 'CoinGecko', network: 'solana', fetchedAt: new Date().toISOString(), tokens })
  } catch (e: any) {
    res.status(e instanceof HttpError ? e.status : 500).json({ error: e instanceof HttpError ? e.message : 'server error' })
  }
}
