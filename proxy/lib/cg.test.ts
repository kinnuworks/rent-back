import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cgBase, parseMints, mapInfo, mapMulti, market, info, rateLimit, HttpError } from './cg.ts'

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'

test('no key is a loud 503, never a quiet fallback', () => {
  assert.throws(() => cgBase({}), (e: any) => e instanceof HttpError && e.status === 503)
})
test('demo and pro keys go to the right host and header', () => {
  assert.equal(cgBase({ COINGECKO_API_KEY: 'k' }).headers['x-cg-demo-api-key'], 'k')
  assert.match(cgBase({ COINGECKO_API_KEY: 'k', COINGECKO_PLAN: 'pro' }).url, /pro-api/)
})
test('mint lists are checked', () => {
  assert.deepEqual(parseMints(`${BONK}, ${BONK}`), [BONK])
  assert.throws(() => parseMints('drop table'), /not a Solana address/)
  assert.throws(() => parseMints(''), /required/)
})
test('honeypot and authority fields map from both spellings', () => {
  const r = mapInfo({ data: { attributes: { is_honeypot: 'yes', mint_authority: 'no', freeze_authority: 'yes', gt_score: 12.5, holders: { count: 9, distribution_percentage: { top_10: '99.1' } } } } })
  assert.deepEqual(r, { honeypot: 'yes', gtScore: 12.5, mintAuthority: false, freezeAuthority: true, holders: 9, top10Pct: 99.1 })
})
test('the rate limit stops a flood', () => {
  for (let i = 0; i < 30; i++) rateLimit('1.2.3.4', 30, 1000)
  assert.throws(() => rateLimit('1.2.3.4', 30, 1001), /too many/)
})
test('live: the real Coingecko API returns BONK market and info (needs COINGECKO_API_KEY)', async () => {
  const m = await market([BONK])
  assert.ok(m[BONK].priceUsd > 0 && m[BONK].liquidityUsd > 1000)
  const i = await info(BONK)
  assert.ok(i.holders && i.holders > 1000)
})

test('a missing price, liquidity or volume stays missing (null), never becomes 0', () => {
  const rows = mapMulti({ data: [{ attributes: { address: 'M1', symbol: 'X', name: 'X', image_url: null, price_usd: null, total_reserve_in_usd: null, volume_usd: { h24: null } } }] })
  assert.equal(rows.M1.priceUsd, null)
  assert.equal(rows.M1.liquidityUsd, null)
  assert.equal(rows.M1.volume24hUsd, null)
})

test('a price or volume that is not a number or numeric string (like [] or {}) is missing, never 0 (bug check note)', () => {
  const rows = mapMulti({ data: [{ attributes: { address: 'M2', symbol: 'X', name: 'X', image_url: null, price_usd: [], total_reserve_in_usd: {}, volume_usd: { h24: true } } }] })
  assert.equal(rows.M2.priceUsd, null); assert.equal(rows.M2.liquidityUsd, null); assert.equal(rows.M2.volume24hUsd, null)
})
