// Devnet practice wallet: gives a judge's own (empty) wallet a few practice tokens and a little devnet SOL,
// so the whole flow, including a real wallet approval, works on a fresh Fake Wallet.
// Each practice token is a devnet copy of a real mainnet token; the app grades it from that token's Coingecko data
// and labels it as a copy. Devnet only: the minter holds no real SOL.
import {
  address, appendTransactionMessageInstructions, createKeyPairSignerFromBytes, createSolanaRpc, createSolanaRpcSubscriptions,
  createTransactionMessage, generateKeyPairSigner, getSignatureFromTransaction, pipe, sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners, type Address,
} from '@solana/kit'
import { getCreateAccountInstruction, getTransferSolInstruction } from '@solana-program/system'
import {
  TOKEN_PROGRAM_ADDRESS, getCreateAssociatedTokenIdempotentInstructionAsync, getInitializeMint2Instruction, getMintSize,
  getMintToCheckedInstruction, findAssociatedTokenPda,
} from '@solana-program/token'
import { HttpError } from './cg.ts'

export type Copy = { symbol: string; copyOf: string | null; decimals: number; amount: bigint; why: string }

// What a judge gets. copyOf = the mainnet mint whose Coingecko data grades the copy (null = a token no DEX lists).
export const PRACTICE_SET: Copy[] = [
  { symbol: 'BONK', copyOf: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', decimals: 5, amount: 1_000_000_00000n, why: 'a live token you keep' },
  { symbol: 'JUP', copyOf: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', decimals: 6, amount: 3_000_000n, why: 'a live token you keep' },
  { symbol: 'NOPOOL', copyOf: null, decimals: 6, amount: 1_000_000_000n, why: 'a token no DEX lists' },
  { symbol: 'EMPTY', copyOf: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', decimals: 6, amount: 0n, why: 'an empty account' },
]

const DEVNET = process.env.DEVNET_RPC_URL ?? 'https://api.devnet.solana.com'
const DEVNET_WS = DEVNET.replace(/^http/, 'ws')
export const PRACTICE_SOL_LAMPORTS = 20_000_000n // 0.02 devnet SOL, enough for the cleanup's fees

const given = new Map<string, number>()
// Whole-instance cap so a script with fresh addresses can't drain the devnet wallet that pays for practice tokens.
const PER_HOUR = 20
let hour = { n: 0, t: 0 }
export function practiceBudget(now = Date.now()) {
  if (now - hour.t > 3_600_000) hour = { n: 0, t: now }
  if (hour.n >= PER_HOUR) throw new HttpError(429, 'practice tokens are busy, try again within the hour')
  hour.n++
}

// A junk airdrop: one token no DEX lists lands in the practice wallet, the way spam lands in real wallets.
// The widget's next refresh finds it and posts the spam alert, so a judge can see that alert on devnet.
export const JUNK: Copy = { symbol: 'AIRDROP', copyOf: null, decimals: 6, amount: 5_000_000_000n, why: 'a junk airdrop' }

export function giveJunk(wallet: string, env: Record<string, string | undefined> = process.env, now = Date.now()) {
  return give(wallet, [JUNK], 'junk:', env, now)
}

export function givePractice(wallet: string, env: Record<string, string | undefined> = process.env, now = Date.now()) {
  return give(wallet, PRACTICE_SET, '', env, now)
}

async function give(wallet: string, set: Copy[], kind: string, env: Record<string, string | undefined>, now: number) {
  if (!env.DEVNET_MINTER_KEY) throw new HttpError(503, 'DEVNET_MINTER_KEY is not set on the server')
  // Every check that can fail runs before a slot of the hour's budget is spent, so junk requests can't use it up.
  let owner: Address
  try { owner = address(wallet) as Address } catch { throw new HttpError(400, 'that is not a valid Solana wallet address') }
  const minter = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(env.DEVNET_MINTER_KEY)))
  const key = kind + wallet
  const last = given.get(key)
  if (last && now - last < 60 * 60_000) throw new HttpError(429, kind ? 'this wallet already got a junk airdrop in the last hour' : 'this wallet already got practice tokens in the last hour')
  practiceBudget(now)
  given.set(key, now) // marked before sending, so parallel calls for one wallet can't all pass
  const rpc = createSolanaRpc(DEVNET)
  const send = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions: createSolanaRpcSubscriptions(DEVNET_WS) } as any)
  const space = BigInt(getMintSize())
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send()
  const { value: funds } = await rpc.getBalance(minter.address).send()
  // each run costs 4 mints, up to 4 token accounts, 0.02 SOL for the wallet and fees: keep 0.05 SOL as the floor
  if (funds < 50_000_000n) given.delete(key)
  if (funds < 50_000_000n) throw new HttpError(503, 'practice tokens are paused: the devnet wallet that pays for them is out of devnet SOL')
  const { value: lifetime } = await rpc.getLatestBlockhash().send()

  const jobs = set.map(async (c) => {
    const mint = await generateKeyPairSigner()
    const [ata] = await findAssociatedTokenPda({ owner, mint: mint.address, tokenProgram: TOKEN_PROGRAM_ADDRESS })
    const ixs: any[] = [
      getCreateAccountInstruction({ payer: minter, newAccount: mint, lamports: rent, space, programAddress: TOKEN_PROGRAM_ADDRESS }),
      getInitializeMint2Instruction({ mint: mint.address, decimals: c.decimals, mintAuthority: minter.address }),
      await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: minter, owner, mint: mint.address }),
    ]
    if (c.amount > 0n) ixs.push(getMintToCheckedInstruction({ mint: mint.address, token: ata, mintAuthority: minter, amount: c.amount, decimals: c.decimals }))
    const msg = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(minter, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(lifetime, m), (m) => appendTransactionMessageInstructions(ixs, m))
    const tx = await signTransactionMessageWithSigners(msg)
    await send(tx as any, { commitment: 'confirmed' })
    return { mint: mint.address, account: ata, symbol: c.symbol, copyOf: c.copyOf, why: c.why, signature: getSignatureFromTransaction(tx) }
  })
  const { value: has } = await rpc.getBalance(owner).send()
  const fund = (async () => {
    if (kind || has >= PRACTICE_SOL_LAMPORTS) return null // the wallet can already pay its own fees; a junk drop sends no SOL
    const msg = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(minter, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(lifetime, m),
      (m) => appendTransactionMessageInstructions([getTransferSolInstruction({ source: minter, destination: owner, amount: PRACTICE_SOL_LAMPORTS })], m))
    const tx = await signTransactionMessageWithSigners(msg)
    await send(tx as any, { commitment: 'confirmed' })
    return getSignatureFromTransaction(tx)
  })()
  const tokens = await Promise.all(jobs)
  const funded = await fund
  return { cluster: 'devnet', wallet, solSignature: funded, tokens }
}
