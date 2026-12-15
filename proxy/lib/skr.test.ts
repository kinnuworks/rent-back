import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isAddress } from '@solana/kit'
import { addressFor } from './skr.ts'
import { HttpError } from './cg.ts'

test('a malformed name is a 400 before any RPC call', async () => {
  await assert.rejects(addressFor('a.b.skr'), (e: any) => e instanceof HttpError && e.status === 400)
  await assert.rejects(addressFor('alice.sol'), (e: any) => e instanceof HttpError && e.status === 400)
})

test('live: a name nobody registered resolves to null, not an error', async () => {
  assert.equal(await addressFor('rentback-unregistered-' + Date.now().toString(36)), null)
})

test('live: a registered .skr name resolves to its owner wallet on mainnet', async () => {
  for (const n of ['alice.skr', 'Bob', ' tom.skr ']) {
    const a = await addressFor(n)
    assert.ok(a && isAddress(a), `${n} should resolve to a wallet address`)
  }
})
