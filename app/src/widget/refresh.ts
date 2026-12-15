// The widget's refresh: grade the followed wallet again, save it, and say which junk tokens are new since last time.
// The widget runs it every 30 minutes; practice mode runs it right after a junk airdrop.
import { gradeWallet, RPC_URL } from '../core/run.ts'
import { DEVNET_RPC } from '../core/network.tsx'
import { savePantry, summarize, type Pantry } from './pantry.ts'

export async function refreshPantry(prev: Pantry): Promise<Pantry> {
  const devnet = prev.network === 'devnet'
  const r = await gradeWallet(prev.wallet, devnet ? DEVNET_RPC : RPC_URL, undefined, devnet ? prev.copies ?? {} : undefined)
  const next = summarize(prev.wallet, prev.mine, r.grades, prev, { network: prev.network, copies: prev.copies })
  await savePantry(next)
  return next
}
