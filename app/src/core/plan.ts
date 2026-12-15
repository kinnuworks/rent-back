// Turns graded accounts into the fewest transactions: burn and close the dead, trim the deposit on the
// ones kept. Every transaction stays under Solana's 1,232-byte limit.
import {
  address, appendTransactionMessageInstruction, createNoopSigner, createTransactionMessage, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, getTransactionMessageSize,
  type Blockhash, type Instruction, type TransactionSigner,
} from '@solana/kit'
import * as tok from '@solana-program/token'
import * as t22 from '@solana-program/token-2022'
import type { Grade } from './grade.ts'

export const TX_LIMIT = 1232

export type Step = { grade: Grade; instructions: Instruction[] }

export function steps(grades: Grade[], owner: TransactionSigner): Step[] {
  const out: Step[] = []
  for (const g of grades) {
    const h = g.holding
    const p = h.program === 'token' ? tok : t22
    const programAddress = h.program === 'token' ? tok.TOKEN_PROGRAM_ADDRESS : t22.TOKEN_2022_PROGRAM_ADDRESS
    const acct = address(h.account)
    if (g.action === 'close') {
      const ix: Instruction[] = []
      if (h.rawAmount !== '0') {
        if (!g.burn) continue
        ix.push(p.getBurnCheckedInstruction({ account: acct, mint: address(h.mint), authority: owner, amount: BigInt(h.rawAmount), decimals: h.decimals }, { programAddress } as any) as Instruction)
      }
      ix.push(p.getCloseAccountInstruction({ account: acct, destination: owner.address, owner }, { programAddress } as any) as Instruction)
      out.push({ grade: g, instructions: ix })
    } else if (g.action === 'keep' && g.lamportsBack > 0) {
      out.push({ grade: g, instructions: [p.getWithdrawExcessLamportsInstruction({ source: acct, destination: owner.address, authority: owner }, { programAddress } as any) as Instruction] })
    }
  }
  return out
}

const PLACEHOLDER = { blockhash: '11111111111111111111111111111111' as Blockhash, lastValidBlockHeight: 0n }

function messageWith(owner: TransactionSigner, ixs: Instruction[], lifetime = PLACEHOLDER) {
  let m: any = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(owner, m), (m) => setTransactionMessageLifetimeUsingBlockhash(lifetime, m))
  for (const ix of ixs) m = appendTransactionMessageInstruction(ix, m)
  return m
}

// Wire size = message + signature count + 64 bytes per signature (one signer: the owner).
export function wireSize(owner: TransactionSigner, ixs: Instruction[]) {
  return getTransactionMessageSize(messageWith(owner, ixs)) + 1 + 64
}

export function batch(all: Step[], owner: TransactionSigner): Step[][] {
  const batches: Step[][] = []
  let cur: Step[] = []
  for (const s of all) {
    const next = [...cur, s]
    if (cur.length && wireSize(owner, next.flatMap((x) => x.instructions)) > TX_LIMIT) { batches.push(cur); cur = [s] }
    else cur = next
  }
  if (cur.length) batches.push(cur)
  return batches
}

export function buildMessage(owner: TransactionSigner, b: Step[], lifetime: { blockhash: Blockhash; lastValidBlockHeight: bigint }) {
  return messageWith(owner, b.flatMap((s) => s.instructions), lifetime)
}

export { createNoopSigner }
