// Sell a token that is still worth something for SOL through Jupiter, so its account can be closed afterwards.
// The Coingecko price is the yardstick: the screen warns when the swap pays far less than Coingecko says the tokens are worth.
import { address, createSolanaRpc, fetchAddressesForLookupTables, getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder, type Transaction } from '@solana/kit'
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
const COMPUTE_BUDGET = 'ComputeBudget111111111111111111111111111111'
// The most a sell may spend on priority fees: more than this and the fee could eat what the swap pays.
export const MAX_PRIORITY_FEE_LAMPORTS = 2_000_000
// Jupiter v6 `route` and `shared_accounts_route`: where the owner, source, payout and optional slots sit in each.
const JUP_ROUTES: Record<string, { authority: number; source: number; dest: number; optional: number[] }> = {
  '229,23,203,151,122,227,173,42': { authority: 1, source: 2, dest: 3, optional: [4, 6] },
  '193,32,155,51,65,214,156,129': { authority: 2, source: 3, dest: 6, optional: [9] },
}
/** What the screen showed: the account being sold, its raw amount, and the quoted SOL out. */
export type SwapExpect = { source: string; inAmount: bigint; outAmount: bigint; lookups?: string[] }
const le = (d: Uint8Array, from: number, bytes: number) => { let v = 0n; for (let i = bytes - 1; i >= 0; i--) v = (v << 8n) | BigInt(d[from + i] ?? 0); return v }

/**
 * Refuses a swap transaction unless it is what the screen shows: the owner is the only signer and fee payer, it calls
 * Jupiter, and every other instruction is bookkeeping Jupiter adds (compute budget, creating token accounts that belong to the owner,
 * syncing or closing wrapped SOL back to the owner). A top-level SOL transfer, a token Approve, SetAuthority or Transfer,
 * or a close that sends lamports to anyone but the owner is refused.
 */
export function checkSwap(tx: Transaction, owner: string, allowed: Set<string> = SWAP_PROGRAMS, mints?: string[], expect?: SwapExpect) {
  const m = getCompiledTransactionMessageDecoder().decode(tx.messageBytes) as any
  // Accounts from lookup tables follow the static ones (all writable, then all read-only); unresolved ones read as undefined.
  const keys: string[] = [...m.staticAccounts.map(String), ...(expect?.lookups ?? [])]
  const closedToOwner = new Set<string>()
  let payout: string | undefined
  if (keys[0] !== owner) throw new Error('swap refused: the fee payer is not your wallet')
  if (m.header.numSignerAccounts !== 1) throw new Error('swap refused: it asks for a second signer')
  let jupiter = 0, cuLimit = 1_400_000n, cuPrice = 0n
  for (const ix of m.instructions) {
    const p = keys[ix.programAddressIndex]
    if (!allowed.has(p)) throw new Error(`swap refused: it calls an unknown program ${p}`)
    const data: Uint8Array = ix.data ?? new Uint8Array()
    const acct = (k: number) => keys[ix.accountIndices?.[k] ?? -1] // undefined when it comes from a lookup table
    if (p === JUP) {
      jupiter++
      if (expect) payout = checkRoute(data, acct, owner, expect)
    }
    else if (p === SYSTEM) throw new Error('swap refused: it moves SOL outside the swap')
    else if (p === ATA_PROGRAM) {
      if (acct(2) !== owner) throw new Error('swap refused: it opens a token account for another wallet at your cost')
      if (data.length > 1 || (data.length === 1 && data[0] > 1)) throw new Error('swap refused: it calls the token account program for something other than creating your account')
      if (mints && !mints.includes(acct(3) as string)) throw new Error('swap refused: it opens a token account for a token outside this swap')
    }
    else if (p === COMPUTE_BUDGET) {
      if (data[0] === 2) cuLimit = le(data, 1, 4)
      else if (data[0] === 3) cuPrice = le(data, 1, 8)
    }
    else if (TOKEN_PROGRAMS.has(p)) {
      if (data[0] === TOKEN_SYNC_NATIVE) continue
      if (data[0] === TOKEN_CLOSE && acct(1) === owner) { closedToOwner.add(acct(0) as string); continue }
      throw new Error('swap refused: it changes a token account outside the swap')
    }
  }
  if (jupiter !== 1) throw new Error(jupiter === 0 ? 'swap refused: it does not call Jupiter' : 'swap refused: it holds more than one swap')
  if ((cuLimit * cuPrice) / 1_000_000n > BigInt(MAX_PRIORITY_FEE_LAMPORTS)) throw new Error('swap refused: its priority fee is above the cap')
  // The wrapped SOL the swap pays out must be unwrapped to the owner in the same transaction. Closing an account the owner
  // doesn't control fails, so a payout to anyone else's account can't get through.
  if (expect && !(payout && closedToOwner.has(payout))) throw new Error('swap refused: the SOL it pays out does not come back to your wallet')
}

function checkRoute(data: Uint8Array, acct: (k: number) => string | undefined, owner: string, e: SwapExpect) {
  const layout = JUP_ROUTES[Array.from(data.subarray(0, 8)).join(',')]
  if (!layout) throw new Error('swap refused: it calls a Jupiter instruction Rent Back does not check')
  if (acct(layout.authority) !== owner || acct(layout.source) !== e.source) throw new Error('swap refused: it sells from an account other than the one on screen')
  if (layout.optional.some((k) => acct(k) !== JUP)) throw new Error('swap refused: it adds a fee account or a third-party destination')
  // Every route ends in_amount u64, quoted_out_amount u64, slippage_bps u16, platform_fee_bps u8.
  const t = data.length - 19
  if (t < 8 || le(data, t, 8) !== e.inAmount) throw new Error('swap refused: it sells a different amount than the one on screen')
  if (le(data, t + 8, 8) < e.outAmount) throw new Error('swap refused: it quotes less SOL than the screen shows')
  if (le(data, t + 16, 2) > BigInt(SLIPPAGE_BPS) || data[t + 18] !== 0) throw new Error('swap refused: its slippage or platform fee is above what Rent Back asked for')
  return acct(layout.dest)
}

/** The addresses a transaction's lookup tables add, in the order its instructions index them. */
export async function lookupAddresses(tx: Transaction, rpcUrl: string): Promise<string[]> {
  const m = getCompiledTransactionMessageDecoder().decode(tx.messageBytes) as any
  const tables: { lookupTableAddress: string; writableIndexes: number[]; readonlyIndexes: number[] }[] = m.addressTableLookups ?? []
  if (!tables.length) return []
  const byTable = await fetchAddressesForLookupTables(tables.map((t) => address(String(t.lookupTableAddress))), createSolanaRpc(rpcUrl))
  const pick = (t: (typeof tables)[number], idx: number[]) => idx.map((i) => {
    const a = byTable[t.lookupTableAddress as any]?.[i]
    if (!a) throw new Error('swap refused: one of its lookup tables could not be read')
    return String(a)
  })
  return [...tables.flatMap((t) => pick(t, t.writableIndexes)), ...tables.flatMap((t) => pick(t, t.readonlyIndexes))]
}

export type SellQuote = { outLamports: number; priceImpactPct: number; route: string; tx: Transaction }

export async function sellQuote(h: Holding, owner: string, base = JUPITER, rpcUrl = process.env.EXPO_PUBLIC_RPC_URL ?? 'https://api.mainnet-beta.solana.com'): Promise<SellQuote> {
  const q = await fetch(`${base}/quote?inputMint=${h.mint}&outputMint=${WSOL_MINT}&amount=${h.rawAmount}&slippageBps=${SLIPPAGE_BPS}`)
  const quote = await q.json().catch(() => ({}))
  if (!q.ok || !quote.outAmount) throw new Error(`no swap route for this token: ${quote.error ?? q.status}`)
  const s = await fetch(`${base}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ quoteResponse: quote, userPublicKey: owner, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: { priorityLevelWithMaxLamports: { priorityLevel: 'high', maxLamports: MAX_PRIORITY_FEE_LAMPORTS / 2 } } }),
  })
  const swap = await s.json().catch(() => ({}))
  if (!s.ok || !swap.swapTransaction) throw new Error(`swap could not be built: ${swap.error ?? s.status}`)
  const tx = getTransactionDecoder().decode(getBase64Encoder().encode(swap.swapTransaction)) as Transaction
  const lookups = await lookupAddresses(tx, rpcUrl)
  checkSwap(tx, owner, SWAP_PROGRAMS, [WSOL_MINT, h.mint], { source: h.account, inAmount: BigInt(h.rawAmount), outAmount: BigInt(quote.outAmount), lookups })
  const route = (quote.routePlan ?? []).map((r: any) => r.swapInfo?.label).filter(Boolean).join(' → ')
  return { outLamports: Number(quote.outAmount), priceImpactPct: Number(quote.priceImpactPct ?? 0), route, tx }
}
