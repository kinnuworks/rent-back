import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarize, history } from './history.ts'
import { HttpError } from './cg.ts'

const day = 86400
// Coingecko sends daily candles newest first: [time, open, high, low, close, volume].
const candles = [[30 * day, 1.2, 1.3, 1.1, 1.0, 5], [20 * day, 4, 8, 3, 4, 50], [10 * day, 2, 2.5, 1.5, 2, 10]]

test('a price history is summed up as its peak, today, and the drop between them', () => {
  const s = summarize(candles)!
  assert.equal(s.peakUsd, 8)
  assert.equal(s.peakAt, new Date(20 * day * 1000).toISOString().slice(0, 10))
  assert.equal(s.lastUsd, 1.0)
  assert.equal(s.dropPct, 87.5)
  assert.equal(s.days, 3)
  assert.equal(s.lastAt, new Date(30 * day * 1000).toISOString().slice(0, 10))
})

test('no candles means no history, never a made-up one', () => {
  assert.equal(summarize([]), null)
  assert.equal(summarize([[day, 0, 0, 0, 0, 0]]), null)
})

test('a malformed mint is a 400 before any Coingecko call', async () => {
  await assert.rejects(history('not-a-mint'), (e: any) => e instanceof HttpError && e.status === 400)
})

test('live: BONK has a 180-day history from its deepest pool (needs COINGECKO_API_KEY)', async () => {
  const h = (await history('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'))!
  assert.ok(h.pool && h.days > 30, JSON.stringify(h))
  assert.ok(h.peakUsd >= h.lastUsd && h.lastUsd > 0)
  assert.ok(h.dropPct >= 0 && h.dropPct < 100)
})
