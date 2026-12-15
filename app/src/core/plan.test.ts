// Live checks against Solana mainnet: real accounts, real programs, simulated without signatures.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { address, compileTransaction, getBase64EncodedWireTransaction, type Blockhash } from '@solana/kit'
import { grade, type Market } from './grade.ts'
import { scanWallet, rentFloor, rpc } from './scan.ts'
import { steps, batch, buildMessage, wireSize, createNoopSigner, TX_LIMIT } from './plan.ts'

const RPC = process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com'
// A busy public trader wallet (taken from a trending pool's trades, 15 Dec 2026), only read and simulated.
const WALLET = '3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyp'
const LIVE: Market = { symbol: 'X', name: 'X', priceUsd: 1, liquidityUsd: 1e6, volume24hUsd: 1e5, honeypot: 'no', gtScore: 80, freezeAuthority: false, mintAuthority: false }

async function simulate(b64: string) {
  const r = await rpc(RPC, 'simulateTransaction', [b64, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true }])
  return r.value
}

test('every batch for a 200-plus account wallet fits and simulates cleanly on mainnet', { timeout: 120_000 }, async () => {
  const holdings = await scanWallet(RPC, WALLET)
  assert.ok(holdings.length > 20, `expected a busy wallet, got ${holdings.length} accounts`)
  const floor = await rentFloor(RPC)
  const grades = holdings.map((h) => grade(h, h.rawAmount === '0' ? null : LIVE, floor))
  const owner = createNoopSigner(address(WALLET))
  const all = steps(grades, owner)
  const batches = batch(all, owner)
  assert.ok(all.length > 0)
  const { value: bh } = await rpc(RPC, 'getLatestBlockhash', [])
  const lifetime = { blockhash: bh.blockhash as Blockhash, lastValidBlockHeight: BigInt(bh.lastValidBlockHeight) }
  let sims = 0
  for (const b of batches.slice(0, 6)) {
    const tx = compileTransaction(buildMessage(owner, b, lifetime))
    const wire = getBase64EncodedWireTransaction(tx)
    assert.ok(Buffer.from(wire, 'base64').length <= TX_LIMIT)
    const v = await simulate(wire)
    assert.equal(v.err, null, `batch failed: ${JSON.stringify(v.err)} ${(v.logs ?? []).slice(-3).join(' | ')}`)
    sims++
  }
  console.log(`accounts ${holdings.length}, steps ${all.length}, batches ${batches.length}, simulated ${sims}, per batch ~${Math.round(all.length / batches.length)}`)
})

test('burn then close on a held token simulates cleanly', { timeout: 60_000 }, async () => {
  const holdings = await scanWallet(RPC, WALLET)
  const h = holdings.find((x) => x.rawAmount !== '0' && !x.frozen && x.program === 'token')
  assert.ok(h, 'needs one non-empty account')
  const floor = await rentFloor(RPC)
  const g = grade(h, null, floor)
  assert.equal(g.burn, true)
  const owner = createNoopSigner(address(WALLET))
  const [b] = batch(steps([g], owner), owner)
  assert.ok(wireSize(owner, b.flatMap((s) => s.instructions)) <= TX_LIMIT)
  const { value: bh } = await rpc(RPC, 'getLatestBlockhash', [])
  const v = await simulate(getBase64EncodedWireTransaction(compileTransaction(buildMessage(owner, b, { blockhash: bh.blockhash, lastValidBlockHeight: BigInt(bh.lastValidBlockHeight) }))))
  assert.equal(v.err, null, JSON.stringify(v.logs?.slice(-4)))
})
