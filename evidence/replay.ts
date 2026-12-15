// Replay on public data (evidence/EVAL_PLAN.md): 200 Solana trader wallets, graded by the app's own code.
//   node --env-file=proxy/.env.local evidence/replay.ts            reuse the saved snapshot if there is one
//   node --env-file=proxy/.env.local evidence/replay.ts --fresh    take a new snapshot
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { cgGet, market, info } from '../proxy/lib/cg.ts'
import { grade, solBack, type Market } from '../app/src/core/grade.ts'
import { scanWallet, rentFloors } from '../app/src/core/scan.ts'

const RPC = process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com'
const SEED = 20261215, POOLS = 20, PER_POOL = 10
const BUILDING = new Set(JSON.parse(readFileSync(new URL('./building-slice.json', import.meta.url), 'utf8')) as string[])
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function shuffle<T>(a: T[], r: () => number) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

// The Demo key is shared with the live app, so a 429 here waits out the minute and tries again (three times at most).
async function patient<T>(call: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await call() } catch (e: any) { if (e?.status !== 429 || i === 3) throw e; await sleep(65_000) }
  }
}

async function snapshot() {
  const r = rng(SEED)
  const pools = (await patient(() => cgGet('/networks/solana/trending_pools'))).data.slice(0, POOLS).map((p: any) => p.attributes.address)
  const wallets: string[] = [], seen = new Set<string>()
  for (const pool of pools) {
    const trades = (await patient(() => cgGet(`/networks/solana/pools/${pool}/trades`))).data.map((t: any) => t.attributes.tx_from_address)
    const pick = shuffle([...new Set<string>(trades)], r).filter((w) => !seen.has(w) && !BUILDING.has(w)).slice(0, PER_POOL)
    pick.forEach((w) => seen.add(w)); wallets.push(...pick); await sleep(2500)
  }
  const rows: any[] = []
  for (const w of wallets) {
    // The free public RPC rate-limits getTokenAccountsByOwner: pace the scans and wait out a 429 (six tries at most).
    let row: any
    for (let i = 0; ; i++) {
      try { row = { wallet: w, holdings: await scanWallet(RPC, w) }; break } catch (e: any) {
        if (!String(e.message).includes('429') || i === 5) { row = { wallet: w, error: String(e.message) }; break }
        await sleep(15_000 * (i + 1))
      }
    }
    rows.push(row); await sleep(2500)
  }
  const mints = [...new Set(rows.flatMap((x) => (x.holdings ?? []).filter((h: any) => h.rawAmount !== '0').map((h: any) => h.mint)))] as string[]
  const mk: Record<string, any> = {}
  for (let i = 0; i < mints.length; i += 30) { Object.assign(mk, await patient(() => market(mints.slice(i, i + 30)))); await sleep(2500) }
  const priced = mints.filter((m) => mk[m]?.priceUsd > 0)
  const inf: Record<string, any> = {}
  for (const m of priced) { try { inf[m] = await patient(() => info(m)) } catch (e: any) { console.error('info failed', m, e?.message); inf[m] = null } await sleep(2600) }
  const floors = await rentFloors(RPC, [165, ...rows.flatMap((x) => (x.holdings ?? []).map((h: any) => h.space))])
  return { takenAt: new Date().toISOString(), seed: SEED, pools, floor: floors[165], floors, rows, market: mk, info: inf }
}

function median(xs: number[]) { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2 }
function bootMedian(xs: number[], r: () => number, B = 10000) {
  const ms = Array.from({ length: B }, () => median(Array.from({ length: xs.length }, () => xs[Math.floor(r() * xs.length)]))).sort((a, b) => a - b)
  return [ms[Math.floor(0.025 * B)], ms[Math.floor(0.975 * B)]]
}

const dir = new URL('./data/', import.meta.url); mkdirSync(dir, { recursive: true })
const saved = new URL('./data/wallets-snapshot.json', import.meta.url)
let snap: any
if (!process.argv.includes('--fresh') && existsSync(saved)) snap = JSON.parse(readFileSync(saved, 'utf8'))
else { snap = await snapshot(); writeFileSync(saved, JSON.stringify(snap)) }
const sha = createHash('sha256').update(readFileSync(saved)).digest('hex')

const per: any[] = []
let held = 0, deadOrSpam = 0
for (const row of snap.rows) {
  if (!row.holdings) continue
  const grades = row.holdings.map((h: any) => {
    const m = snap.market[h.mint]; const f = snap.info[h.mint]
    const market: Market | null = m ? { ...m, honeypot: f?.honeypot ?? 'unknown', gtScore: f?.gtScore ?? null, freezeAuthority: f?.freezeAuthority ?? false, mintAuthority: f?.mintAuthority ?? false } : null
    return grade({ ...h, closeBlocked: h.closeBlocked ?? false }, market, snap.floors?.[h.space] ?? snap.floor)
  })
  const t = solBack(grades, { withOptIn: false })
  const optIn = solBack(grades).totalLamports - t.totalLamports
  for (const g of grades) if (g.holding.rawAmount !== '0') { held++; if (['unlisted', 'dead', 'spam', 'stale'].includes(g.label)) deadOrSpam++ }
  per.push({ wallet: row.wallet, accounts: grades.length, sol: t.totalLamports / 1e9, close: t.closeLamports / 1e9, trim: t.trimLamports / 1e9, optInUnlisted: optIn / 1e9 })
}
const r = rng(SEED)
const sols = per.map((p) => p.sol)
const [lo, hi] = bootMedian(sols, r)
const wilson = execFileSync('python3', ['-I', new URL('./interval.py', import.meta.url).pathname, 'wilson', String(deadOrSpam), String(held)]).toString().trim()
const out = {
  kind: 'Back-test on public data', snapshot: 'evidence/data/wallets-snapshot.json', sha256: sha, takenAt: snap.takenAt,
  wallets: per.length, failedScans: snap.rows.length - per.length,
  medianSolBack: median(sols), medianInterval95: [lo, hi], medianClose: median(per.map((p) => p.close)), medianTrim: median(per.map((p) => p.trim)),
  walletsWithAnyBack: per.filter((p) => p.sol > 0).length,
  heldTokens: held, deadOrSpam, deadShareWilson95: wilson, baseline: 'CoinGecko Research: 53.2% of GeckoTerminal tokens have failed (Jan 2026)',
  successRule1: lo >= 0.01 ? 'holds (low end >= 0.01 SOL)' : 'does not hold (low end < 0.01 SOL)',
}
writeFileSync(new URL('./data/replay-result.json', import.meta.url), JSON.stringify({ ...out, perWallet: per }, null, 1))
console.log(JSON.stringify(out, null, 1))
