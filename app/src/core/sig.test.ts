import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getBase58Encoder } from '@solana/kit'
import { sigText } from './sig.ts'

test('wallet signatures come back as bytes or base58; both become the base58 text an explorer takes', () => {
  const s = '5Es2q82r5n7hPwqtWSRJy8PqcUGc5TQ6YoXBK5Za3aAA4omtNSWVYC72xJtxqvtCJ986WLohrVHnd33QGeVqV9ZD'
  const bytes = new Uint8Array(getBase58Encoder().encode(s))
  assert.equal(sigText(bytes), s)
  assert.equal(sigText(s), s)
  assert.equal(sigText(Array.from(bytes)), s)
})
