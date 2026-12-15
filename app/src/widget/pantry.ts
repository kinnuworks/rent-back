// What the home-screen widget shows, saved by the app and refreshed by the widget every 30 minutes.
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { Grade } from '../core/grade.ts'
import { solBack } from '../core/grade.ts'

// network and copies are set for a practice wallet on devnet: the refresh grades it there, from its copies' Coingecko data.
export type Pantry = { wallet: string; mine: boolean; lamportsBack: number; toClose: number; kept: number; spam: number; spamLamports?: number; mints: string[]; at: string; newSpam?: string[]; network?: 'mainnet' | 'devnet'; copies?: Record<string, string | null> }
const KEY = 'rentback:pantry'

export function summarize(wallet: string, mine: boolean, grades: Grade[], prev?: Pantry | null, where: Pick<Pantry, 'network' | 'copies'> = {}): Pantry {
  const t = solBack(grades, { withOptIn: false })
  const mints = grades.map((g) => g.holding.mint)
  const old = new Set(prev?.wallet === wallet ? prev.mints : mints)
  const newSpam = grades.filter((g) => !old.has(g.holding.mint) && (g.label === 'spam' || g.label === 'unlisted')).map((g) => g.market?.symbol ?? g.holding.mint.slice(0, 4))
  return {
    wallet, mine, lamportsBack: t.totalLamports, toClose: grades.filter((g) => g.action === 'close' && !g.optIn).length,
    kept: grades.filter((g) => g.action === 'keep').length, spam: grades.filter((g) => g.label === 'spam' || g.label === 'unlisted').length,
    spamLamports: grades.filter((g) => g.label === 'spam' || g.label === 'unlisted').reduce((n, g) => n + g.lamportsBack, 0),
    mints, at: new Date().toISOString(), newSpam, ...where,
  }
}
export async function savePantry(p: Pantry) { await AsyncStorage.setItem(KEY, JSON.stringify(p)) }
export async function loadPantry(): Promise<Pantry | null> { const s = await AsyncStorage.getItem(KEY); return s ? JSON.parse(s) : null }
