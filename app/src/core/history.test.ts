import { test } from 'node:test'
import assert from 'node:assert/strict'
import { historyLine, fetchHistory } from './history.ts'

test('the history line says how far the token fell from its peak and when, and when it last traded if that was a while ago', () => {
  const today = '2026-12-15'
  assert.equal(historyLine({ pool: 'p', dex: 'raydium', days: 180, peakUsd: 0.0012345, peakAt: '2026-07-03', lastUsd: 0.0000021, lastAt: '2026-12-15', dropPct: 99.83 }, today),
    'Coingecko: down 99.8% from its high of $0.00123 on 3 Jul')
  assert.equal(historyLine({ pool: 'p', dex: null, days: 1, peakUsd: 0.0015, peakAt: '2026-08-19', lastUsd: 0.0015, lastAt: '2026-08-19', dropPct: 0.3 }, today),
    'Coingecko: down 0.3% from its high of $0.0015 on 19 Aug, last traded 19 Aug')
  assert.equal(historyLine({ pool: 'p', dex: null, days: 12, peakUsd: 2, peakAt: '2026-12-10', lastUsd: 2, lastAt: '2026-12-14', dropPct: 0 }, today),
    'Coingecko: at its high of $2.00')
})

test('no history is said plainly', () => {
  assert.equal(historyLine(null), 'Coingecko has no price history for it: no pool has traded it')
})

test('live: the proxy returns a history for BONK', async () => {
  const h = await fetchHistory('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')
  assert.ok(h && h.days > 30 && h.peakUsd >= h.lastUsd)
})
