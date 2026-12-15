// Reads every Token and Token-2022 account a wallet owns, straight from Solana RPC.
import type { Holding } from './grade.ts'

export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

async function rpc(url: string, method: string, params: unknown[]) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  if (!r.ok) throw new Error(`Solana RPC answered ${r.status} for ${method}`)
  const j = await r.json()
  if (j.error) throw new Error(`Solana RPC ${method}: ${j.error.message}`)
  return j.result
}

export async function scanWallet(rpcUrl: string, owner: string): Promise<Holding[]> {
  const out: Holding[] = []
  for (const [prog, kind] of [[TOKEN, 'token'], [TOKEN_2022, 'token2022']] as const) {
    const res = await rpc(rpcUrl, 'getTokenAccountsByOwner', [owner, { programId: prog }, { encoding: 'jsonParsed', commitment: 'confirmed' }])
    for (const a of res.value) {
      const i = a.account.data.parsed.info
      out.push({
        account: a.pubkey, mint: i.mint, program: kind, rawAmount: i.tokenAmount.amount,
        uiAmount: Number(i.tokenAmount.uiAmountString ?? 0), decimals: i.tokenAmount.decimals,
        lamports: a.account.lamports, space: a.account.space, frozen: i.state === 'frozen',
        closeBlocked: !!i.closeAuthority && i.closeAuthority !== owner,
      })
    }
  }
  return out
}

export async function rentFloor(rpcUrl: string, space = 165): Promise<number> {
  return rpc(rpcUrl, 'getMinimumBalanceForRentExemption', [space])
}

/** Rent-exempt minimum for each distinct account size (Token-2022 accounts with extensions are bigger than 165 bytes). */
export async function rentFloors(rpcUrl: string, spaces: number[]): Promise<Record<number, number>> {
  const uniq = [...new Set(spaces)]
  const vals = await Promise.all(uniq.map((s) => rentFloor(rpcUrl, s)))
  return Object.fromEntries(uniq.map((s, i) => [s, vals[i]]))
}

export { rpc }
