import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rentFloors } from './scan.ts'

test('live: rent minimum per account size, bigger Token-2022 accounts need more', async () => {
  const f = await rentFloors('https://api.mainnet-beta.solana.com', [165, 170, 165])
  assert.equal(Object.keys(f).length, 2)
  assert.ok(f[170] > f[165])
})
