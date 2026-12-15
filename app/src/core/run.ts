// One wallet, start to finish: scan, Coingecko data, grade, total.
import { grade, solBack, type Grade } from './grade.ts'
import { scanWallet, rentFloors } from './scan.ts'
import { marketFor } from './market.ts'

export const RPC_URL = process.env.EXPO_PUBLIC_RPC_URL ?? 'https://api.mainnet-beta.solana.com'

const ORDER = { close: 0, sell: 1, keep: 2, skip: 3 } as const
// Within a group, what Coingecko graded comes first: spam and dead tokens before plain empty accounts, opt-in unlisted last.
const LABEL_FIRST: Record<string, number> = { spam: 0, dead: 1, stale: 2, empty: 3, unlisted: 4, fading: 0, live: 0, nft: 1, locked: 2, frozen: 0, seeker: 0 }

// copies: for practice tokens on devnet, the mainnet mint each one copies (null = a token no DEX lists).
export async function gradeWallet(owner: string, rpcUrl = RPC_URL, proxy?: string, copies?: Record<string, string | null>) {
  const holdings = await scanWallet(rpcUrl, owner)
  const floors = await rentFloors(rpcUrl, [165, ...holdings.map((h) => h.space)])
  const floor = floors[165]
  const real = (mint: string) => (copies ? copies[mint] ?? null : mint)
  const market = await marketFor(holdings.flatMap((h) => { const m = real(h.mint); return m ? [{ ...h, mint: m }] : [] }), proxy)
  const grades: Grade[] = holdings
    .filter((h) => !copies || h.mint in copies)
    .map((h) => { const m = real(h.mint); const g = grade(h, m ? market[m] ?? null : null, floors[h.space] ?? floor); if (copies && g.market) g.market = { ...g.market, symbol: `${g.market.symbol} (practice copy)` }; return g })
    .sort((a, b) => ORDER[a.action] - ORDER[b.action] || LABEL_FIRST[a.label] - LABEL_FIRST[b.label] || b.lamportsBack - a.lamportsBack)
  return { owner, grades, totals: solBack(grades), floor, scannedAt: new Date().toISOString() }
}
