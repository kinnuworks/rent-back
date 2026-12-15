import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deadShare, grade, solBack, WSOL_MINT, type Holding, type Market } from './grade.ts'

const base: Holding = {
  account: 'Acc1', mint: 'Mint1', program: 'token', rawAmount: '1000000', uiAmount: 1,
  decimals: 6, lamports: 2_039_280, space: 165, frozen: false,
}
const live: Market = {
  symbol: 'LIVE', name: 'Live', priceUsd: 2, liquidityUsd: 500_000, volume24hUsd: 90_000,
  honeypot: 'no', gtScore: 70, freezeAuthority: false, mintAuthority: false,
}
const FLOOR = 754_475

test('an empty account is closed and returns its whole deposit', () => {
  const g = grade({ ...base, rawAmount: '0', uiAmount: 0 }, live, FLOOR)
  assert.equal(g.action, 'close')
  assert.equal(g.lamportsBack, 2_039_280)
  assert.match(g.reasons[0], /empty/i)
})

test('a live token is kept and trimmed to today\'s rent minimum', () => {
  const g = grade(base, live, FLOOR)
  assert.equal(g.action, 'keep')
  assert.equal(g.lamportsBack, 2_039_280 - FLOOR)
})

test('a kept account already at the minimum returns nothing', () => {
  assert.equal(grade({ ...base, lamports: FLOOR }, live, FLOOR).lamportsBack, 0)
})

test('a token Coingecko has no pool for is offered for closing as unlisted, but only by opt-in (it may be an LP or vault token)', () => {
  const g = grade(base, null, FLOOR)
  assert.equal(g.action, 'close')
  assert.equal(g.label, 'unlisted')
  assert.equal(g.burn, true)
  assert.equal(g.optIn, true)
})

test('dead and spam tokens are closed by default, not opt-in', () => {
  const dead = grade({ ...base, uiAmount: 1 }, { ...live, priceUsd: 0.5, liquidityUsd: 40 }, FLOOR)
  assert.equal(dead.label, 'dead')
  assert.ok(!dead.optIn)
  const spam = grade(base, { ...live, honeypot: 'yes' }, FLOOR)
  assert.ok(!spam.optIn)
})

test('solBack leaves opt-in grades out of the default total', () => {
  const t = solBack([grade(base, null, FLOOR), grade({ ...base, rawAmount: '0', uiAmount: 0 }, live, FLOOR)], { withOptIn: false })
  assert.equal(t.closeLamports, 2_039_280)
})

test('a honeypot is closed as spam even if it shows a price', () => {
  const g = grade({ ...base, uiAmount: 1000 }, { ...live, honeypot: 'yes' }, FLOOR)
  assert.equal(g.action, 'close')
  assert.equal(g.label, 'spam')
})

test('under $100 of liquidity is dead', () => {
  const g = grade(base, { ...live, priceUsd: 0.5, liquidityUsd: 40, volume24hUsd: 0 }, FLOOR)
  assert.equal(g.action, 'close')
  assert.equal(g.label, 'dead')
  assert.match(g.reasons.join(' '), /\$40/)
})

test('a fading token with real value is offered for sale, never burned', () => {
  const g = grade({ ...base, uiAmount: 50 }, { ...live, priceUsd: 0.5, liquidityUsd: 3_000, volume24hUsd: 20 }, FLOOR)
  assert.equal(g.action, 'sell')
  assert.equal(g.valueUsd, 25)
  assert.equal(g.burn, false)
})

test('dust worth cents with no trades today is closed as stale', () => {
  const g = grade({ ...base, uiAmount: 10 }, { ...live, priceUsd: 0.001, liquidityUsd: 2_000, volume24hUsd: 0 }, FLOOR)
  assert.equal(g.action, 'close')
  assert.equal(g.label, 'stale')
})

test('anything worth a dollar or more is never closed unless it is spam', () => {
  const g = grade({ ...base, uiAmount: 5 }, { ...live, priceUsd: 1, liquidityUsd: 150, volume24hUsd: 0 }, FLOOR)
  assert.notEqual(g.action, 'close')
})

test('a frozen account is skipped with a reason', () => {
  const g = grade({ ...base, frozen: true }, null, FLOOR)
  assert.equal(g.action, 'skip')
  assert.match(g.reasons[0], /frozen/i)
})

test('wrapped SOL is never trimmed (the instruction does not support it)', () => {
  const g = grade({ ...base, mint: 'So11111111111111111111111111111111111111112' }, live, FLOOR)
  assert.equal(g.lamportsBack, 0)
})

test('solBack totals close and trim apart', () => {
  const gs = [grade({ ...base, rawAmount: '0', uiAmount: 0 }, live, FLOOR), grade(base, live, FLOOR)]
  const t = solBack(gs)
  assert.equal(t.closeLamports, 2_039_280)
  assert.equal(t.trimLamports, 2_039_280 - FLOOR)
  assert.equal(t.totalLamports, 2 * 2_039_280 - FLOOR)
})

test('an account another app can close is never closed, but its extra deposit still comes back', () => {
  const g = grade({ ...base, rawAmount: '0', uiAmount: 0, closeBlocked: true }, null, FLOOR)
  assert.equal(g.action, 'keep')
  assert.equal(g.label, 'locked')
  assert.equal(g.lamportsBack, 2_039_280 - FLOOR)
  assert.equal(g.burn, false)
})

test('an NFT (decimals 0), such as the Seeker Genesis Token, is never burned even with no Coingecko pool', () => {
  const sgt = { ...base, program: 'token2022' as const, decimals: 0, rawAmount: '1', uiAmount: 1, space: 170, lamports: 2_074_080 }
  const g = grade(sgt, null, 789_275)
  assert.equal(g.action, 'keep')
  assert.equal(g.label, 'nft')
  assert.equal(g.burn, false)
  assert.equal(g.lamportsBack, 2_074_080 - 789_275)
})

test('an empty NFT account is still closed', () => {
  const g = grade({ ...base, decimals: 0, rawAmount: '0', uiAmount: 0 }, null, FLOOR)
  assert.equal(g.action, 'close')
  assert.equal(g.label, 'empty')
})

test('deadShare counts held tokens graded dead, stale, unlisted or spam, not empty accounts or NFTs', () => {
  const held = (label: string, raw = '5') => ({ label, holding: { ...base, rawAmount: raw } }) as any
  const r = deadShare([held('dead'), held('spam'), held('unlisted'), held('stale'), held('live'), held('fading'), held('nft'), held('empty', '0')])
  assert.deepEqual(r, { dead: 4, held: 6 })
})

test('a token whose price comes back unreadable is kept, never sold or burned', () => {
  for (const priceUsd of [NaN, Infinity, -1]) for (const m of [live, { ...live, volume24hUsd: 50, liquidityUsd: 40 }]) {
    const g = grade(base, { ...m, priceUsd }, FLOOR)
    assert.equal(g.action, 'keep')
    assert.equal(g.burn, false)
  }
})

test('with no Coingecko price, the pool size caps what the tokens could fetch: under $1 closes, $1 to $100 waits for a tick, more is kept', () => {
  const at = (liquidityUsd: number | null) => grade(base, { ...live, priceUsd: null, liquidityUsd, volume24hUsd: 0 } as any, FLOOR)
  for (const liq of [null, 100, 4006]) { const g = at(liq); assert.equal(g.action, 'keep', String(liq)); assert.equal(g.burn, false) }
  const tiny = at(0.44)
  assert.equal(tiny.action, 'close'); assert.equal(tiny.label, 'dead'); assert.ok(!tiny.optIn)
  const small = at(50)
  assert.equal(small.action, 'close'); assert.equal(small.optIn, true)
  assert.match(small.reasons.join(' '), /no price/i)
})

test('with a known price, a missing pool or volume figure counts as none (Coingecko leaves them out when nothing trades)', () => {
  const g = grade(base, { ...live, priceUsd: 0.000001, liquidityUsd: null } as any, FLOOR)
  assert.equal(g.action, 'close'); assert.equal(g.label, 'dead')
  const v = grade(base, { ...live, priceUsd: 0.000001, volume24hUsd: null } as any, FLOOR)
  assert.equal(v.action, 'close'); assert.equal(v.label, 'stale')
})

test('wrapped SOL that holds SOL is kept and never burned, with or without a Coingecko row (bug check at 734b58a)', () => {
  const wsol = { ...base, mint: WSOL_MINT, rawAmount: '5000000', uiAmount: 0.005, decimals: 9, lamports: 7_039_280 }
  for (const m of [null, { ...live, symbol: 'SOL', priceUsd: null } as any, { ...live, symbol: 'SOL', priceUsd: 0.000001 }]) {
    const g = grade(wsol, m, FLOOR)
    assert.equal(g.action, 'keep', JSON.stringify(m?.priceUsd ?? 'no row'))
    assert.equal(g.burn, false)
  }
})

test('a token worth under $1 whose market still trades is kept, never sent to Sell first (bug check at 2c56e3e)', () => {
  const dust = { ...base, uiAmount: 1000, rawAmount: '1000' }
  for (const priceUsd of [0.0005, 0]) {
    const g = grade(dust, { ...live, priceUsd, liquidityUsd: 500, volume24hUsd: 50 }, FLOOR)
    assert.equal(g.action, 'keep', String(priceUsd)); assert.equal(g.burn, false)
  }
})

test('a balance that reads as NaN or negative is kept and never burned (bug check at 2c56e3e)', () => {
  for (const uiAmount of [NaN, -5]) {
    const g = grade({ ...base, uiAmount, rawAmount: '1000' }, { ...live, priceUsd: 0.0005, liquidityUsd: 20, volume24hUsd: 0 }, FLOOR)
    assert.equal(g.action, 'keep', String(uiAmount)); assert.equal(g.burn, false)
  }
})
