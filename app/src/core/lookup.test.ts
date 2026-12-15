import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseLookup, resolveLookup } from './lookup.ts'

test('the lookup box takes a wallet address or a Seeker .skr name', () => {
  assert.deepEqual(parseLookup(' 3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyp '), { address: '3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyp' })
  assert.deepEqual(parseLookup('Alice.skr'), { skr: 'alice.skr' })
  assert.deepEqual(parseLookup('alice'), { skr: 'alice.skr' })
  assert.equal(parseLookup('alice.sol'), null)
  assert.equal(parseLookup('a.b.skr'), null)
  assert.equal(parseLookup(''), null)
})

test('live: a .skr name becomes its owner wallet through the proxy; an unknown name says so', async () => {
  const r = await resolveLookup('alice.skr')
  assert.match(r.address, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
  assert.equal(r.name, 'alice.skr')
  await assert.rejects(resolveLookup('rentback-nobody-' + Date.now().toString(36) + '.skr'), /No wallet holds/)
  await assert.rejects(resolveLookup('alice.sol'), /wallet address or a \.skr name/)
})

test('a proxy answer that is not a wallet address is rejected, never read', async () => {
  const { createServer } = await import('node:http')
  const srv = createServer((_q, r) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ name: 'alice.skr', owner: '../../etc' })) })
  await new Promise<void>((ok) => srv.listen(0, ok))
  try {
    const port = (srv.address() as any).port
    await assert.rejects(resolveLookup('alice.skr', `http://127.0.0.1:${port}`), /Could not look up/)
  } finally { srv.close() }
})

test('an address-length typo (an "l" or "0") is called an invalid address, not looked up as a .skr name (bug check note)', () => {
  assert.equal(parseLookup('3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyl'), null)
})
test('the error for an address-length typo says it is not a wallet address', async () => {
  await assert.rejects(resolveLookup('3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyl'), /not a valid wallet address/)
})
