// Sell a token that is still worth something for SOL through Jupiter, so its account can be closed afterwards.
// The Coingecko price is the yardstick: the screen warns when the swap pays far less than Coingecko says the tokens are worth.
import { getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder, type Transaction } from '@solana/kit'
import { WSOL_MINT, type Holding } from './grade.ts'

export const JUPITER = 'https://lite-api.jup.ag/swap/v1'
export const SLIPPAGE_BPS = 300
export const WARN_SHORTFALL = 0.15

export function coingeckoLamports(uiAmount: number, priceUsd: number, solUsd: number) {
  return Math.round(((uiAmount * priceUsd) / solUsd) * 1e9)
}

/** Share of the Coingecko value the swap would lose, or null when there is no Coingecko value to compare. */
export function shortfall(outLamports: number, cgLamports: number) {
  if (!cgLamports) return null
  return Math.max(0, Math.round((1 - outLamports / cgLamports) * 1000) / 1000)
}

// Programs a Jupiter sell may call. Anything else means the swap isn't what the screen shows.
export const SWAP_PROGRAMS = new Set([
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', // Jupiter aggregator v6
  'ComputeBudget111111111111111111111111111111',
  '11111111111111111111111111111111',
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
])

const JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
const SYSTEM = '11111111111111111111111111111111'
const TOKEN_PROGRAMS = new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'])
const TOKEN_CLOSE = 9, TOKEN_SYNC_NATIVE = 17
const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'

/**
 * Refuses a swap transaction unless it is what the screen shows: the owner is the only signer and fee payer, it calls
 * Jupiter, and every other instruction is bookkeeping Jupiter adds (compute budget, creating token accounts that belong to the owner,
 * syncing or closing wrapped SOL back to the owner). A top-level SOL transfer, a token Approve, SetAuthority or Transfer,
 * or a close that sends lamports to anyone but the owner is refused.
 */
export function checkSwap(tx: Transaction, owner: string, allowed: Set<string> = SWAP_PROGRAMS) {
  const m = getCompiledTransactionMessageDecoder().decode(tx.messageBytes) as any
  const keys: string[] = m.staticAccounts.map(String)
  if (keys[0] !== owner) throw new Error('swap refused: the fee payer is not your wallet')
  if (m.header.numSignerAccounts !== 1) throw new Error('swap refused: it asks for a second signer')
  let jupiter = 0
  for (const ix of m.instructions) {
    const p = keys[ix.programAddressIndex]
    if (!allowed.has(p)) throw new Error(`swap refused: it calls an unknown program ${p}`)
    const data: Uint8Array = ix.data ?? new Uint8Array()
    const acct = (k: number) => keys[ix.accountIndices?.[k] ?? -1] // undefined when it comes from a lookup table
    if (p === JUP) jupiter++
    else if (p === SYSTEM) throw new Error('swap refused: it moves SOL outside the swap')
    else if (p === ATA_PROGRAM && acct(2) !== owner) throw new Error('swap refused: it opens a token account for another wallet at your cost')
    else if (TOKEN_PROGRAMS.has(p)) {
      if (data[0] === TOKEN_SYNC_NATIVE) continue
      if (data[0] === TOKEN_CLOSE && acct(1) === owner) continue
      throw new Error('swap refused: it changes a token account outside the swap')
    }
  }
  if (jupiter === 0) throw new Error('swap refused: it does not call Jupiter')
}

export type SellQuote = { outLamports: number; priceImpactPct: number; route: string; tx: Transaction }

export async function sellQuote(h: Holding, owner: string, base = JUPITER): Promise<SellQuote> {
  const q = await fetch(`${base}/quote?inputMint=${h.mint}&outputMint=${WSOL_MINT}&amount=${h.rawAmount}&slippageBps=${SLIPPAGE_BPS}`)
  const quote = await q.json().catch(() => ({}))
  if (!q.ok || !quote.outAmount) throw new Error(`no swap route for this token: ${quote.error ?? q.status}`)
  const s = await fetch(`${base}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ quoteResponse: quote, userPublicKey: owner, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: 'auto' }),
  })
  const swap = await s.json().catch(() => ({}))
  if (!s.ok || !swap.swapTransaction) throw new Error(`swap could not be built: ${swap.error ?? s.status}`)
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(swap.swapTransaction)) as Transaction
  checkSwap(tx, owner)
  const route = (quote.routePlan ?? []).map((r: any) => r.swapInfo?.label).filter(Boolean).join(' → ')
  return { outLamports: Number(quote.outAmount), priceImpactPct: Number(quote.priceImpactPct ?? 0), route, tx }
}
