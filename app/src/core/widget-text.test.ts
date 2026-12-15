import { test } from 'node:test'
import assert from 'node:assert/strict'
import { solText, widgetLines } from './widget-text.ts'

test('the widget leads with the SOL that will come back', () => {
  assert.deepEqual(widgetLines({ lamportsBack: 300_000_000, toClose: 115, kept: 113, spam: 0, spamLamports: 0 }),
    { headline: '0.30 SOL back', detail: '115 to close · 113 kept' })
})

test('when only spam waits for a tick, the widget says so instead of "0.000 SOL back"', () => {
  assert.deepEqual(widgetLines({ lamportsBack: 0, toClose: 0, kept: 2, spam: 2, spamLamports: 4_078_560 }),
    { headline: '2 spam to review', detail: '0.004 SOL inside · 2 kept' })
  assert.deepEqual(widgetLines({ lamportsBack: 0, toClose: 0, kept: 2, spam: 1, spamLamports: 2_039_280 }).headline, '1 spam to review')
})

test('spam is still counted next to SOL that comes back', () => {
  assert.deepEqual(widgetLines({ lamportsBack: 2_039_280, toClose: 1, kept: 2, spam: 2, spamLamports: 4_078_560 }),
    { headline: '0.002 SOL back', detail: '1 to close · 2 kept · 2 spam' })
})

test('an all-clean wallet says it plainly', () => {
  assert.deepEqual(widgetLines({ lamportsBack: 0, toClose: 0, kept: 3, spam: 0, spamLamports: 0 }), { headline: 'All clean', detail: '3 kept' })
})

test('a few hundred lamports never read as "0.000 SOL" (bug check note)', () => {
  assert.equal(solText(400), '<0.001')
  assert.equal(solText(99_999_999), '0.100')
})
