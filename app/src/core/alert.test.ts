import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spamAlert } from './alert.ts'

const base = { wallet: 'W', mine: true, lamportsBack: 25_000_000, toClose: 12, kept: 3, spam: 5, mints: [], at: '' }

test('no alert without new spam', () => {
  assert.equal(spamAlert({ ...base, newSpam: [] }), null)
})

test('no alert for a wallet that is not yours (sample or lookup)', () => {
  assert.equal(spamAlert({ ...base, mine: false, newSpam: ['FREE'] }), null)
})

test('alert names the new spam and the SOL waiting', () => {
  const a = spamAlert({ ...base, newSpam: ['FREE', 'CLAIM'] })!
  assert.equal(a.title, '2 spam tokens just landed in your wallet')
  assert.equal(a.body, 'FREE, CLAIM. Tap to close them: 0.025 SOL is waiting.')
})

test('one spam token, singular', () => {
  assert.equal(spamAlert({ ...base, newSpam: ['FREE'] })!.title, 'A spam token just landed in your wallet')
})
