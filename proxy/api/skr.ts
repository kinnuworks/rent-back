import { HttpError, rateLimit } from '../lib/cg.ts'
import { addressFor } from '../lib/skr.ts'

export default async function handler(req: any, res: any) {
  try {
    rateLimit('skr:' + String(req.headers['x-forwarded-for'] ?? 'local').split(',')[0], 20)
    rateLimit('skr:all', 300) // one instance never sends the RPC more than 300 name reads a minute, whoever asks
    const name = new URL(req.url, 'http://x').searchParams.get('name') ?? ''
    if (name.length > 80) throw new HttpError(400, 'not a .skr name')
    const owner = await addressFor(name)
    res.setHeader('cache-control', owner ? 'no-store' : 's-maxage=300')
    if (!owner) return res.status(404).json({ error: 'no wallet holds that .skr name' })
    res.status(200).json({ name, owner })
  } catch (e: any) {
    res.status(e instanceof HttpError ? e.status : 500).json({ error: e instanceof HttpError ? e.message : 'server error' })
  }
}
