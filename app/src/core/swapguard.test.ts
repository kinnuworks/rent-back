// Offline: transactions that pretend to be a Jupiter sell must be refused before the wallet sees them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AccountRole, address, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, pipe,
  setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, type Blockhash } from '@solana/kit'
import { checkSwap } from './sell.ts'

const OWNER = '3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyp'
const THIEF = 'Fw1piYxupxhnaXwegWZ36W3UoyWr8SU5tMPZTMSLbYEy'
const JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const SYSTEM = '11111111111111111111111111111111'
const ACCT = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'

function tx(ixs: { programAddress: string; accounts: { address: string; role: AccountRole }[]; data: number[] }[]) {
  const m = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayer(address(OWNER), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: '11111111111111111111111111111111' as Blockhash, lastValidBlockHeight: 1n }, m),
    (m) => appendTransactionMessageInstructions(ixs.map((i) => ({ programAddress: address(i.programAddress), accounts: i.accounts.map((a) => ({ address: address(a.address), role: a.role })), data: new Uint8Array(i.data) })), m))
  return compileTransaction(m as any)
}
const jup = { programAddress: JUP, accounts: [{ address: OWNER, role: AccountRole.WRITABLE_SIGNER }], data: [1, 2, 3] }
const u64 = (n: number) => { const b = new Array(8).fill(0); let v = BigInt(n); for (let i = 0; i < 8; i++) { b[i] = Number(v & 255n); v >>= 8n } return b }

test('a plain SOL transfer to another address is refused', () => {
  const t = tx([{ programAddress: SYSTEM, accounts: [{ address: OWNER, role: AccountRole.WRITABLE_SIGNER }, { address: THIEF, role: AccountRole.WRITABLE }], data: [2, 0, 0, 0, ...u64(5e9)] }])
  assert.throws(() => checkSwap(t, OWNER), /refused/)
})

test('a SOL transfer hidden next to a real Jupiter call is refused', () => {
  const t = tx([jup, { programAddress: SYSTEM, accounts: [{ address: OWNER, role: AccountRole.WRITABLE_SIGNER }, { address: THIEF, role: AccountRole.WRITABLE }], data: [2, 0, 0, 0, ...u64(5e9)] }])
  assert.throws(() => checkSwap(t, OWNER), /refused/)
})

test('a token Approve or SetAuthority from the owner is refused', () => {
  const approve = tx([jup, { programAddress: TOKEN, accounts: [{ address: ACCT, role: AccountRole.WRITABLE }, { address: THIEF, role: AccountRole.READONLY }, { address: OWNER, role: AccountRole.WRITABLE_SIGNER }], data: [4, ...u64(1)] }])
  assert.throws(() => checkSwap(approve, OWNER), /refused/)
  const setAuth = tx([jup, { programAddress: TOKEN, accounts: [{ address: ACCT, role: AccountRole.WRITABLE }, { address: OWNER, role: AccountRole.WRITABLE_SIGNER }], data: [6, 2, 1, ...Array(32).fill(7)] }])
  assert.throws(() => checkSwap(setAuth, OWNER), /refused/)
})

test('a transaction with no Jupiter call is refused', () => {
  assert.throws(() => checkSwap(tx([{ programAddress: 'ComputeBudget111111111111111111111111111111', accounts: [], data: [2, 0, 0, 0, 0] }]), OWNER), /refused/)
})

test('closing the wrapped-SOL account back to the owner after the swap is allowed; closing it to someone else is not', () => {
  const close = (dest: string) => tx([jup, { programAddress: TOKEN, accounts: [{ address: ACCT, role: AccountRole.WRITABLE }, { address: dest, role: AccountRole.WRITABLE }, { address: OWNER, role: AccountRole.WRITABLE_SIGNER }], data: [9] }])
  assert.doesNotThrow(() => checkSwap(close(OWNER), OWNER))
  assert.throws(() => checkSwap(close(THIEF), OWNER), /refused/)
})

test('creating a token account is allowed only for the owner, never for another wallet at the owner\'s cost', () => {
  const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
  const WSOL = 'So11111111111111111111111111111111111111112'
  const create = (wallet: string) => tx([jup, { programAddress: ATA, accounts: [
    { address: OWNER, role: AccountRole.WRITABLE_SIGNER }, { address: ACCT, role: AccountRole.WRITABLE }, { address: wallet, role: AccountRole.READONLY },
    { address: WSOL, role: AccountRole.READONLY }, { address: SYSTEM, role: AccountRole.READONLY }, { address: TOKEN, role: AccountRole.READONLY }], data: [1] }])
  assert.doesNotThrow(() => checkSwap(create(OWNER), OWNER))
  assert.throws(() => checkSwap(create(THIEF), OWNER), /refused/)
})

const CB = 'ComputeBudget111111111111111111111111111111'
const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]

test('a second Jupiter instruction (a hidden extra swap) is refused', () => {
  assert.throws(() => checkSwap(tx([jup, jup]), OWNER), /refused/)
})

test('a priority fee above the cap is refused; a normal one passes', () => {
  const fee = (limit: number, microLamports: number) => tx([
    { programAddress: CB, accounts: [], data: [2, ...u32(limit)] },
    { programAddress: CB, accounts: [], data: [3, ...u64(microLamports)] }, jup])
  assert.doesNotThrow(() => checkSwap(fee(300_000, 100_000), OWNER))
  assert.throws(() => checkSwap(fee(1_400_000, 1_000_000_000), OWNER), /fee/)
})

test('token accounts may be created only for the mints in the swap', () => {
  const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
  const WSOL = 'So11111111111111111111111111111111111111112'
  const OTHER = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
  const create = (mint: string, disc: number[]) => tx([jup, { programAddress: ATA, accounts: [
    { address: OWNER, role: AccountRole.WRITABLE_SIGNER }, { address: ACCT, role: AccountRole.WRITABLE }, { address: OWNER, role: AccountRole.READONLY },
    { address: mint, role: AccountRole.READONLY }, { address: SYSTEM, role: AccountRole.READONLY }, { address: TOKEN, role: AccountRole.READONLY }], data: disc }])
  assert.doesNotThrow(() => checkSwap(create(WSOL, [1]), OWNER, undefined, [WSOL]))
  assert.throws(() => checkSwap(create(OTHER, [1]), OWNER, undefined, [WSOL]), /refused/)
  assert.throws(() => checkSwap(create(WSOL, [2]), OWNER, undefined, [WSOL]), /refused/)
})

// A Jupiter v6 `route` call laid out as the live API builds it: token program, owner, source, destination, the
// optional destination and platform-fee slots set to Jupiter itself (meaning none), destination mint, event authority, program.
const ROUTE = [229, 23, 203, 151, 122, 227, 173, 42]
const SRC = 'HtDKAsBvj2bDz5JSxMKUTxBBMKDWBC4qLUBpqT6HrNo7'
const DEST = '4oEV62u6p6mWgKwM4xn1JQ8Ycj1DhhGJ4CJb4mnHBSqX'
const WSOL_M = 'So11111111111111111111111111111111111111112'
const EVENT = 'D8cy77BBepLMngZx6ZukaTff5hCt1HrWyKk3Hnd9oitf'
const u16 = (n: number) => [n & 255, (n >> 8) & 255]
function route(o: { source?: string; dest?: string; fee?: string; inAmt?: number; outAmt?: number; slippage?: number; disc?: number[] } = {}) {
  const r = AccountRole
  return { programAddress: JUP, accounts: [
    { address: TOKEN, role: r.READONLY }, { address: OWNER, role: r.WRITABLE_SIGNER }, { address: o.source ?? SRC, role: r.WRITABLE },
    { address: o.dest ?? DEST, role: r.WRITABLE }, { address: JUP, role: r.READONLY }, { address: WSOL_M, role: r.READONLY },
    { address: o.fee ?? JUP, role: r.READONLY }, { address: EVENT, role: r.READONLY }, { address: JUP, role: r.READONLY }],
    data: [...(o.disc ?? ROUTE), 0, 0, 0, 0, ...u64(o.inAmt ?? 1000), ...u64(o.outAmt ?? 5000), ...u16(o.slippage ?? 300), 0] }
}
const unwrap = (acct: string) => ({ programAddress: TOKEN, accounts: [
  { address: acct, role: AccountRole.WRITABLE }, { address: OWNER, role: AccountRole.WRITABLE }, { address: OWNER, role: AccountRole.WRITABLE_SIGNER }], data: [9] })
const expect = { source: SRC, inAmount: 1000n, outAmount: 5000n }

test('a real-shaped Jupiter sell of the holding on screen passes', () => {
  assert.doesNotThrow(() => checkSwap(tx([route(), unwrap(DEST)]), OWNER, undefined, undefined, expect))
})

test('a Jupiter sell that pays out to an account not closed back to the owner is refused', () => {
  assert.throws(() => checkSwap(tx([route({ dest: THIEF }), unwrap(DEST)]), OWNER, undefined, undefined, expect), /refused/)
  assert.throws(() => checkSwap(tx([route()]), OWNER, undefined, undefined, expect), /refused/)
})

test('a Jupiter sell with a platform fee, another source, a wider slippage or a lower quote than shown is refused', () => {
  for (const bad of [{ fee: THIEF }, { source: ACCT }, { inAmt: 999_999 }, { slippage: 10_000 }, { outAmt: 1 }, { disc: [1, 2, 3, 4, 5, 6, 7, 8] }])
    assert.throws(() => checkSwap(tx([route(bad), unwrap(DEST)]), OWNER, undefined, undefined, expect), /refused/, JSON.stringify(bad))
})
