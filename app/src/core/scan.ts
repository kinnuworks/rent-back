// Reads every Token and Token-2022 account a wallet owns, straight from Solana RPC.
import type { Holding } from './grade.ts'

export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
// Group mint of the Seeker Genesis Token collection; every SGT's metadata pointer targets it too (docs.solanamobile.com).
export const SGT_GROUP = 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te'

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
  await markSgt(rpcUrl, out)
  return out
}

/** Marks held Seeker Genesis Tokens: a Token-2022 mint whose group member and metadata pointer both name the SGT group. */
async function markSgt(rpcUrl: string, hs: Holding[]) {
  const mints = [...new Set(hs.filter((h) => h.program === 'token2022' && h.rawAmount !== '0' && h.decimals === 0).map((h) => h.mint))]
  for (let i = 0; i < mints.length; i += 100) {
    const part = mints.slice(i, i + 100)
    const res = await rpc(rpcUrl, 'getMultipleAccounts', [part, { encoding: 'jsonParsed', commitment: 'confirmed' }])
    part.forEach((mint, k) => {
      const a = res.value[k]
      if (!a || a.owner !== TOKEN_2022) return
      const ext: { extension: string; state: any }[] = a.data?.parsed?.info?.extensions ?? []
      const group = ext.find((e) => e.extension === 'tokenGroupMember')?.state?.group
      const meta = ext.find((e) => e.extension === 'metadataPointer')?.state?.metadataAddress
      if (group === SGT_GROUP && meta === SGT_GROUP) for (const h of hs) if (h.mint === mint) h.sgt = true
    })
  }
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
