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

test('alert names the new junk tokens and the SOL waiting, without calling unlisted tokens spam', () => {
  const a = spamAlert({ ...base, newSpam: ['FREE', 'CLAIM'] })!
  assert.equal(a.title, '2 junk tokens just landed in your wallet')
  assert.equal(a.body, 'FREE, CLAIM: spam or listed on no exchange. Tap to review them; 0.025 SOL is waiting.')
})

test('one token, singular', () => {
  assert.equal(spamAlert({ ...base, newSpam: ['FREE'] })!.title, 'A junk token just landed in your wallet')
})

test('links and domains in spam token names never reach the lock screen', () => {
  const a = spamAlert({ ...base, newSpam: ['Claim at fr33-sol.io', 'https://x.co/airdrop', 'BONK'] })!
  assert.doesNotMatch(a.body, /\.io|https?:|x\.co/)
  assert.match(a.body, /BONK/)
})

test('with nothing chosen yet (unlisted tokens are opt-in) the alert names no SOL amount, and one token reads singular', () => {
  const a = spamAlert({ ...base, lamportsBack: 0, newSpam: ['DJRP'] })!
  assert.equal(a.body, 'DJRP: spam or listed on no exchange. Tap to review it.')
  assert.doesNotMatch(a.body, /0\.000/)
})

test('any domain, short link or spaced-out link in a name is filtered, whatever its ending (bug check at e530b07)', () => {
  for (const bad of ['claim-sol.live', 'bit.ly/3xYz', 'airdrop.cc', 'claim.ink', 't . me/scam', 'visit claim[.]sol', 'go to x dot com']) {
    const a = spamAlert({ ...base, newSpam: [bad] })!
    assert.equal(a.body, '1 token: spam or listed on no exchange. Tap to review it; 0.025 SOL is waiting.', bad)
  }
})

test('a plain token name with no link still shows', () => {
  assert.match(spamAlert({ ...base, newSpam: ['Dr Pepe 2.0'] })!.body, /^Dr Pepe 2\.0:/)
})
