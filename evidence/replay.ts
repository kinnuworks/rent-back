// Replay on public data (evidence/EVAL_PLAN.md): 60 Solana trader wallets (3 per trending pool, bots skipped), graded by the app's own code.
// Coingecko calls are capped by the proxy's daily guard: run with CG_DAILY_BUDGET=1200 (the plan's cap).
//   CG_DAILY_BUDGET=1200 node --env-file=proxy/.env.local evidence/replay.ts            reuse the saved snapshot if there is one
//   CG_DAILY_BUDGET=1200 node --env-file=proxy/.env.local evidence/replay.ts --fresh    take a new snapshot
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { cgGet, market, info } from '../proxy/lib/cg.ts'
import { grade, solBack, type Market } from '../app/src/core/grade.ts'
import { scanWallet, rentFloors } from '../app/src/core/scan.ts'

const RPC = process.env.SOLANA_RPC_URL ?? 'https://api.mainnet-beta.solana.com'
const SEED = 20261215, POOLS = 20, PER_POOL = 3, MAX_HELD = 150
const BUILDING = new Set(JSON.parse(readFileSync(new URL('./building-slice.json', import.meta.url), 'utf8')) as string[])
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function shuffle<T>(a: T[], r: () => number) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

// The Demo key is shared with the live app, so a 429 here waits out the minute and tries again (three times at most).
async function patient<T>(call: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await call() } catch (e: any) { if (!(e?.status === 429 || String(e?.message).includes('busy')) || i === 3) throw e; await sleep(65_000) }
  }
}

async function scanPatiently(w: string) {
  // The free public RPC rate-limits getTokenAccountsByOwner: wait out a 429 (six tries at most).
  for (let i = 0; ; i++) {
    try { return await scanWallet(RPC, w) } catch (e: any) {
      if (!String(e.message).includes('429') || i === 5) return null
      await sleep(15_000 * (i + 1))
    }
  }
}

// Progress is saved after every step, so a stopped run picks up where it left off.
async function snapshot() {
  const prog = new URL('./data/scan-progress.json', import.meta.url)
  const save = (p: any) => writeFileSync(prog, JSON.stringify(p))
  let p: any = existsSync(prog) ? JSON.parse(readFileSync(prog, 'utf8')) : null
  if (!p) {
    const r = rng(SEED)
    const pools = (await patient(() => cgGet('/networks/solana/trending_pools'))).data.slice(0, POOLS).map((x: any) => x.attributes.address)
    const cands: string[][] = [], seen = new Set<string>()
    for (const pool of pools) {
      const trades = (await patient(() => cgGet(`/networks/solana/pools/${pool}/trades`))).data.map((t: any) => t.attributes.tx_from_address)
      const order = shuffle([...new Set<string>(trades)], r).filter((w) => !seen.has(w) && !BUILDING.has(w))
      order.forEach((w) => seen.add(w)); cands.push(order); await sleep(2500)
    }
    p = { takenAt: new Date().toISOString(), pools, cands, rows: [], tried: [], skippedBots: 0, failedScans: 0, market: {}, info: {} }
    save(p)
  }
  // 1. Wallets: PER_POOL per pool in the seeded order, skipping bots (more than MAX_HELD tokens with a balance).
  for (let i = 0; i < p.pools.length; i++) {
    for (const w of p.cands[i]) {
      if (p.rows.filter((x: any) => x.pool === i).length >= PER_POOL) break
      if (p.tried.includes(w)) continue
      const holdings = await scanPatiently(w)
      p.tried.push(w)
      if (!holdings) p.failedScans++
      else if (holdings.filter((h: any) => h.rawAmount !== '0').length > MAX_HELD) p.skippedBots++
      else p.rows.push({ pool: i, wallet: w, holdings })
      save(p); await sleep(2500)
    }
  }
  // 2. Market data for every held token (30 per call), as the app asks for it.
  const held = [...new Set<string>(p.rows.flatMap((x: any) => x.holdings.filter((h: any) => h.rawAmount !== '0').map((h: any) => h.mint)))].sort()
  const todo = held.filter((m) => !(m in p.market))
  for (let i = 0; i < todo.length; i += 30) {
    const part = todo.slice(i, i + 30)
    const got = await patient(() => market(part))
    for (const m of part) p.market[m] = got[m] ?? null
    save(p); await sleep(2500)
  }
  // 3. The honeypot and authority check, for the same tokens the app checks: the first 30 priced held tokens of each wallet.
  for (const row of p.rows) {
    const mine = [...new Set<string>(row.holdings.filter((h: any) => h.rawAmount !== '0').map((h: any) => h.mint))].sort()
    row.infoMints = mine.filter((m) => p.market[m]?.priceUsd > 0).slice(0, 30)
    for (const m of row.infoMints) {
      if (m in p.info) continue
      try { p.info[m] = await patient(() => info(m)) } catch (e: any) {
        if (String(e?.message).includes('used up')) throw e
        console.error('info failed', m, e?.message); p.info[m] = null
      }
      save(p); await sleep(2600)
    }
  }
  const floors = await rentFloors(RPC, [165, ...p.rows.flatMap((x: any) => x.holdings.map((h: any) => h.space))])
  return { takenAt: p.takenAt, seed: SEED, pools: p.pools, perPool: PER_POOL, maxHeld: MAX_HELD, skippedBots: p.skippedBots, failedScans: p.failedScans, floor: floors[165], floors, rows: p.rows, market: p.market, info: p.info }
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
    const m = snap.market[h.mint]; const f = (row.infoMints ?? []).includes(h.mint) ? snap.info[h.mint] : null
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
  wallets: per.length, skippedBots: snap.skippedBots, failedScans: snap.failedScans, maxHeld: snap.maxHeld,
  medianSolBack: median(sols), medianInterval95: [lo, hi], medianClose: median(per.map((p) => p.close)), medianTrim: median(per.map((p) => p.trim)),
  walletsWithAnyBack: per.filter((p) => p.sol > 0).length,
  heldTokens: held, deadOrSpam, deadShareWilson95: wilson, baseline: 'CoinGecko Research: 53.2% of GeckoTerminal tokens have failed (Jan 2026)',
  successRule1: lo >= 0.01 ? 'holds (low end >= 0.01 SOL)' : 'does not hold (low end < 0.01 SOL)',
}
writeFileSync(new URL('./data/replay-result.json', import.meta.url), JSON.stringify({ ...out, perWallet: per }, null, 1))
console.log(JSON.stringify(out, null, 1))
