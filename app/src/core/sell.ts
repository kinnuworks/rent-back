// Sell a token that is still worth something for SOL through Jupiter, so its account can be closed afterwards.
// The Coingecko price is the yardstick: the screen warns when the swap pays far less than Coingecko says the tokens are worth.
import { getBase64Encoder, getTransactionDecoder, type Transaction } from '@solana/kit'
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
  const route = (quote.routePlan ?? []).map((r: any) => r.swapInfo?.label).filter(Boolean).join(' → ')
  return { outLamports: Number(quote.outAmount), priceImpactPct: Number(quote.priceImpactPct ?? 0), route, tx }
}
