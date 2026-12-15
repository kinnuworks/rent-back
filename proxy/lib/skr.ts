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
  try { return (await resolveSkrDomain(rpc, n))?.owner?.toString() ?? null }
  catch { throw new HttpError(503, 'could not reach Solana to read the name') }
}
