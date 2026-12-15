import { test } from 'node:test'
import assert from 'node:assert/strict'
import { market, budget, HttpError, _resetForTests, PER_MINUTE } from './cg.ts'

const A = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const B = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const env = { COINGECKO_API_KEY: 'test' }

function fakeFetch() {
  const calls: string[] = []
  globalThis.fetch = (async (url: string) => {
    calls.push(url)
    const ids = url.split('/multi/')[1]?.split(',') ?? []
    return new Response(JSON.stringify({ data: ids.filter((m) => m === A).map((m) => ({ attributes: { address: m, symbol: 'X', name: 'X', price_usd: '1', total_reserve_in_usd: '5', volume_usd: { h24: '2' } } })) }), { status: 200 })
  }) as any
  return calls
}

test('market answers are cached per token, including tokens Coingecko does not know', async () => {
  _resetForTests(); const calls = fakeFetch()
  const first = await market([A, B], env)
  assert.equal(calls.length, 1)
  assert.ok(first[A] && !first[B])
  const again = await market([B, A], env)
  assert.equal(calls.length, 1, 'second call, any order, is served from the cache')
  assert.deepEqual(again, first)
})

test('a global per-minute budget stops a flood of uncached calls with a clear error', () => {
  _resetForTests()
  for (let i = 0; i < PER_MINUTE; i++) budget(1000)
  assert.throws(() => budget(1000), (e: any) => e instanceof HttpError && e.status === 503)
  budget(1000 + 61_000)
})
