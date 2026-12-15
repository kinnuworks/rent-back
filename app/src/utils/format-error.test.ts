import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatError } from './format-error.ts'

test('no network reads plainly, other errors pass through', () => {
  assert.match(formatError(new Error('fetch failed: java.net.UnknownHostException: Unable to resolve host "api.devnet.solana.com"')), /No connection to the network/)
  assert.equal(formatError(new Error('That is not a Solana wallet address.')), 'That is not a Solana wallet address.')
})
