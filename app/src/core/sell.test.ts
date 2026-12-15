import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coingeckoLamports, shortfall, sellQuote, checkSwap } from './sell.ts'
import type { Holding } from './grade.ts'

test('Coingecko value of a holding in lamports', () => {
  // 1,000 tokens at $0.02 with SOL at $200 = $20 = 0.1 SOL
  assert.equal(coingeckoLamports(1000, 0.02, 200), 100_000_000)
})

test('shortfall compares the swap quote with the Coingecko value', () => {
  assert.equal(shortfall(90_000_000, 100_000_000), 0.1)
  assert.equal(shortfall(110_000_000, 100_000_000), 0)
  assert.equal(shortfall(50_000_000, 0), null)
})

test('live: a Jupiter sell quote and an unsigned swap transaction for the owner', async () => {
  const owner = '3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyp'
  const h: Holding = {
    account: 'HtDKAs2UMQzMx66cwwuUPEVX24u1NGD6drFU86gS1swy', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', program: 'token',
    rawAmount: '100000000000', uiAmount: 1_000_000, decimals: 5, lamports: 2039280, space: 165, frozen: false,
  }
  const q = await sellQuote(h, owner)
  assert.ok(q.outLamports > 0, 'quote returns SOL')
  assert.ok(q.tx.messageBytes.length > 0)
  assert.ok(Object.keys(q.tx.signatures).includes(owner), 'the owner is a signer of the swap')
})

test('live: a swap built for someone else, or calling an unknown program, is refused before the wallet sees it', async () => {
  const owner = '3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyp'
  const h: Holding = {
    account: 'HtDKAs2UMQzMx66cwwuUPEVX24u1NGD6drFU86gS1swy', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', program: 'token',
    rawAmount: '100000000000', uiAmount: 1_000_000, decimals: 5, lamports: 2039280, space: 165, frozen: false,
  }
  const q = await sellQuote(h, owner)
  assert.doesNotThrow(() => checkSwap(q.tx, owner))
  assert.throws(() => checkSwap(q.tx, 'Fw1piYxupxhnaXwegWZ36W3UoyWr8SU5tMPZTMSLbYEy'), /fee payer/)
  assert.throws(() => checkSwap(q.tx, owner, new Set()), /program/)
})
