import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nameFor, addressFor } from './skr.ts'
import { HttpError } from './cg.ts'

const SEEKER_OWNER = 'D2ehKLUQApN8ZxcANjwuTJC7bk7BMJn2voofXy17tCrs'

test('a malformed name or address is a 400 before any RPC call', async () => {
  await assert.rejects(addressFor('a.b.skr'), (e: any) => e instanceof HttpError && e.status === 400)
  await assert.rejects(addressFor('alice.sol'), (e: any) => e instanceof HttpError && e.status === 400)
  await assert.rejects(nameFor('not-an-address'), (e: any) => e instanceof HttpError && e.status === 400)
})

test('live: a name nobody registered resolves to null, not an error', async () => {
  assert.equal(await addressFor('rentback-unregistered-' + Date.now().toString(36)), null)
})

test('live: a Seeker owner\'s primary .skr name resolves back to the same wallet', async () => {
  const name = await nameFor(SEEKER_OWNER)
  if (name === null) return // this wallet chose no primary name; the forward test above still runs
  assert.match(name, /\.skr$/)
  assert.equal(await addressFor(name), SEEKER_OWNER)
})
