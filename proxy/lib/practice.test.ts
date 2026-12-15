// Live on devnet with our devnet minter (DEVNET_MINTER_KEY). Fails loudly if the minter has no devnet SOL.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSigner, createSolanaRpc } from '@solana/kit'
import { givePractice, giveJunk, PRACTICE_SET } from './practice.ts'

test('a fresh wallet gets every practice token and fee money on devnet', { timeout: 120_000 }, async () => {
  const w = await generateKeyPairSigner()
  const r = await givePractice(w.address)
  assert.equal(r.tokens.length, PRACTICE_SET.length)
  const rpc = createSolanaRpc('https://api.devnet.solana.com')
  const bal = await rpc.getBalance(w.address, { commitment: 'confirmed' }).send()
  assert.ok(bal.value >= 20_000_000n)
  const accts = await rpc.getTokenAccountsByOwner(w.address, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' as any }, { encoding: 'jsonParsed', commitment: 'confirmed' }).send()
  assert.equal(accts.value.length, PRACTICE_SET.length)
})

test('a junk airdrop lands one token no DEX lists, and only once an hour per wallet', { timeout: 120_000 }, async () => {
  const w = await generateKeyPairSigner()
  const r = await giveJunk(w.address)
  assert.equal(r.tokens.length, 1)
  assert.equal(r.tokens[0].copyOf, null)
  const rpc = createSolanaRpc('https://api.devnet.solana.com')
  const accts = await rpc.getTokenAccountsByOwner(w.address, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' as any }, { encoding: 'jsonParsed', commitment: 'confirmed' }).send()
  assert.equal(accts.value.length, 1)
  await assert.rejects(giveJunk(w.address), /last hour/)
})
