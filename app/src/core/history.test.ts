import { test } from 'node:test'
import assert from 'node:assert/strict'
import { historyLine, fetchHistory } from './history.ts'

test('the history line says how far the token fell from its peak, with the date and the source', () => {
  assert.equal(historyLine({ pool: 'p', dex: 'raydium', days: 180, peakUsd: 0.0012345, peakAt: '2026-07-03', lastUsd: 0.0000021, dropPct: 99.83 }),
    'Coingecko: down 99.8% from its high of $0.00123 on 3 Jul (last 180 days)')
  assert.equal(historyLine({ pool: 'p', dex: null, days: 12, peakUsd: 2, peakAt: '2026-12-10', lastUsd: 2, dropPct: 0 }),
    'Coingecko: at its high of $2.00 (last 12 days)')
})

test('no history is said plainly', () => {
  assert.equal(historyLine(null), 'Coingecko has no price history for it: no pool has traded it')
})

test('live: the proxy returns a history for BONK', async () => {
  const h = await fetchHistory('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')
  assert.ok(h && h.days > 30 && h.peakUsd >= h.lastUsd)
})

test('a one-day history says "last day", not "last 1 days"', () => {
  assert.equal(historyLine({ pool: 'p', dex: null, days: 1, peakUsd: 0.0018, peakAt: '2026-12-15', lastUsd: 0.0018, dropPct: 0 }), 'Coingecko: at its high of $0.0018 (last day)')
})
