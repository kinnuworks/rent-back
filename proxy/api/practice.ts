import { HttpError, parseMints, rateLimit } from '../lib/cg.ts'
import { givePractice } from '../lib/practice.ts'

export const config = { maxDuration: 60 }

export default async function handler(req: any, res: any) {
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'POST only')
    rateLimit('practice:' + String(req.headers['x-forwarded-for'] ?? 'local').split(',')[0], 3)
    const [wallet] = parseMints(new URL(req.url, 'http://x').searchParams.get('wallet'), 1)
    res.status(200).json(await givePractice(wallet))
  } catch (e: any) {
    if (!(e instanceof HttpError)) console.error('practice failed', e)
    res.status(e instanceof HttpError ? e.status : 500).json({ error: e instanceof HttpError ? e.message : 'server error' })
  }
}
