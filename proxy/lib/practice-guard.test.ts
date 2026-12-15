// Bug check at e530b07 (first found at 78e89b2): junk requests must not use up the hour's practice slots,
// and the per-IP limit must key on an IP the caller can't set.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { givePractice, practiceBudget } from './practice.ts'
import { clientIp, HttpError } from './cg.ts'

const badKey = { DEVNET_MINTER_KEY: JSON.stringify(Array(64).fill(1)) }
const junk = (i: number) => ('1'.repeat(12) + 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz' + i).slice(0, 44)

test('a malformed wallet address is a 400 and spends no practice slot', async () => {
  const now = 1_000_000_000
  for (let i = 0; i < 25; i++) {
    await assert.rejects(givePractice(junk(i), badKey, now + i), (e: any) => e instanceof HttpError && e.status === 400)
  }
  for (let i = 0; i < 20; i++) practiceBudget(now + 100) // all 20 slots of the hour are still free
})

test('a request whose minter key is bad spends no practice slot', async () => {
  const now = 2_000_000_000
  for (let i = 0; i < 25; i++) {
    await assert.rejects(givePractice('3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyp', badKey, now + i * 3_700_000))
  }
  const t = now + 25 * 3_700_000
  for (let i = 0; i < 20; i++) practiceBudget(t)
})

test('the per-IP limit keys on the platform-set client IP, never a spoofable x-forwarded-for', () => {
  assert.equal(clientIp({ headers: { 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '1.2.3.4, 203.0.113.7' } }), '203.0.113.7')
  assert.equal(clientIp({ headers: { 'x-vercel-forwarded-for': '198.51.100.2', 'x-forwarded-for': '9.9.9.9' } }), '198.51.100.2')
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '9.9.9.9, 198.51.100.9' } }), '198.51.100.9')
  assert.equal(clientIp({ headers: {} }), 'local')
})
