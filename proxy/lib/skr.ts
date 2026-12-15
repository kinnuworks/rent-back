// Seeker .skr names (AllDomains, always mainnet) for the wallet lookup: a typed name becomes the address it is read for.
// Read-only: nothing here builds a payment, so there is no send-time re-resolution to worry about.
import { normalizeSkrName, resolveSkrDomain } from '@solana-mobile/skr-domain'
import { createSolanaRpc } from '@solana/kit'
import { HttpError } from './cg.ts'

const rpc = createSolanaRpc(process.env.MAINNET_RPC_URL ?? 'https://api.mainnet-beta.solana.com')

/** name → owner address, or null when the name is unregistered or expired. */
export async function addressFor(name: string): Promise<string | null> {
  let n: string
  try { n = normalizeSkrName(name) } catch { throw new HttpError(400, 'not a .skr name') }
  try { return (await resolveSkrDomain(rpc, n, { abortSignal: AbortSignal.timeout(5000) }))?.owner?.toString() ?? null }
  catch (e: any) {
    if (/NFT-wrapped/i.test(String(e?.message))) throw new HttpError(422, 'that .skr name is wrapped as an NFT, which Rent Back cannot read yet')
    throw new HttpError(503, 'could not reach Solana to read the name')
  }
}
