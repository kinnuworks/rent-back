import { HttpError, rateLimit } from '../lib/cg.ts'
import { history } from '../lib/history.ts'

export default async function handler(req: any, res: any) {
  try {
    rateLimit('history:' + String(req.headers['x-forwarded-for'] ?? 'local').split(',')[0], 10)
    const h = await history(new URL(req.url, 'http://x').searchParams.get('mint') ?? '')
    res.setHeader('cache-control', 's-maxage=3600, stale-while-revalidate=3600')
    res.status(200).json({ source: 'CoinGecko', network: 'solana', fetchedAt: new Date().toISOString(), history: h })
  } catch (e: any) {
    res.status(e instanceof HttpError ? e.status : 500).json({ error: e instanceof HttpError ? e.message : 'server error' })
  }
}
