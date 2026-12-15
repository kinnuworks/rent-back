// Live on mainnet: a wallet that holds a Seeker Genesis Token (found from the SGT the Solana Mobile docs link).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scanWallet } from './scan.ts'
import { grade } from './grade.ts'

const RPC = process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com'
const HOLDER = 'D2ehKLUQApN8ZxcANjwuTJC7bk7BMJn2voofXy17tCrs'
const SGT = '5mXbkqKz883aufhAsx3p5Z1NcvD2ppZbdTTznM6oUKLj'

test('the scan marks a held Seeker Genesis Token by its group and metadata pointer', { timeout: 60_000 }, async () => {
  const hs = await scanWallet(RPC, HOLDER)
  const h = hs.find((x) => x.mint === SGT)
  assert.ok(h, 'the SGT account is found')
  assert.equal(h!.sgt, true)
  assert.ok(hs.filter((x) => x.mint !== SGT).every((x) => !x.sgt), 'no other token is marked')
})

test('a Seeker Genesis Token is kept and named, even though its account is frozen', () => {
  const g = grade({ account: 'A', mint: SGT, program: 'token2022', rawAmount: '1', uiAmount: 1, decimals: 0, lamports: 2_074_080, space: 170, frozen: true, closeBlocked: false, sgt: true }, null, 2_074_080)
  assert.equal(g.action, 'keep')
  assert.equal(g.label, 'seeker')
  assert.equal(g.burn, false)
})
