// Grades one token account from its onchain state and Coingecko's market data.
// Pure and deterministic: the app, the tests and the evidence replay all use this file.

export type Holding = {
  account: string
  mint: string
  program: 'token' | 'token2022'
  rawAmount: string
  uiAmount: number
  decimals: number
  lamports: number
  space: number
  frozen: boolean
  /** Someone other than the owner holds the account's close authority (often a trading bot). */
  closeBlocked?: boolean
  /** A Seeker Genesis Token (checked by its Token-2022 group and metadata pointer, as Solana Mobile's own package does). */
  sgt?: boolean
}

export type Market = {
  symbol: string
  name: string
  priceUsd: number
  liquidityUsd: number
  volume24hUsd: number
  honeypot: 'yes' | 'no' | 'unknown'
  gtScore: number | null
  freezeAuthority: boolean
  mintAuthority: boolean
}

export type Action = 'keep' | 'sell' | 'close' | 'skip'
export type Label = 'live' | 'fading' | 'empty' | 'unlisted' | 'spam' | 'dead' | 'stale' | 'frozen' | 'locked' | 'nft' | 'seeker'

export type Grade = {
  holding: Holding
  market: Market | null
  action: Action
  label: Label
  reasons: string[]
  valueUsd: number
  lamportsBack: number
  burn: boolean
  /** Left out of the default cleanup; the user has to tick it. */
  optIn?: boolean
}

export const WSOL_MINT = 'So11111111111111111111111111111111111111112'
export const DEAD_LIQUIDITY_USD = 100
export const KEEP_VALUE_USD = 1
export const FADING_VOLUME_USD = 100

const usd = (n: number) =>
  n >= 1000 ? `$${Math.round(n).toLocaleString('en-US')}` : n >= 1 ? `$${n.toFixed(n >= 100 ? 0 : 2)}` : `$${n.toFixed(4)}`

export function grade(h: Holding, m: Market | null, rentFloorLamports: number): Grade {
  const valueUsd = m ? h.uiAmount * m.priceUsd : 0
  const trim = h.mint === WSOL_MINT ? 0 : Math.max(0, h.lamports - rentFloorLamports)
  const out = (action: Action, label: Label, reasons: string[], lamportsBack: number, burn = false): Grade => ({
    holding: h, market: m, action, label, reasons, valueUsd, lamportsBack, burn,
  })

  // A held SGT sits in a frozen account by design; it is the wallet's proof of a Seeker phone, so it is named and left alone.
  if (h.sgt) return out('keep', 'seeker', ['Your Seeker Genesis Token: it shows this wallet belongs to a Seeker phone', 'Rent Back never closes or burns it'], 0)
  if (h.frozen) return out('skip', 'frozen', ['Frozen by the token issuer, so it can\'t be closed'], 0)
  if (h.closeBlocked && (h.rawAmount === '0' || !m || m.honeypot === 'yes' || valueUsd < KEEP_VALUE_USD))
    return out('keep', 'locked', ['Another app holds the right to close this account', trim > 0 ? 'The deposit above today\'s rent minimum still comes back to you' : 'Its deposit is already at today\'s minimum'], trim)
  if (h.rawAmount === '0') return out('close', 'empty', ['Empty account: nothing left in it'], h.lamports)
  if (h.decimals === 0)
    return out('keep', 'nft', ['An NFT or collectible (like the Seeker Genesis Token): Rent Back never burns these', trim > 0 ? 'The deposit above today\'s rent minimum still comes back to you' : 'Its deposit is already at today\'s minimum'], trim)
  if (!m) return { ...out('close', 'unlisted', ['Coingecko tracks no pool for this token on any DEX', 'Usually airdrop spam, but LP and vault tokens look the same: tap to include it'], h.lamports, true), optIn: true }
  if (m.honeypot === 'yes') return out('close', 'spam', ['Coingecko flags it as a honeypot: it can\'t be sold'], h.lamports, true)
  if (![m.priceUsd, m.liquidityUsd, m.volume24hUsd].every((v) => typeof v === 'number' && Number.isFinite(v)) || m.priceUsd < 0)
    return out('keep', 'live', ['Coingecko sent no usable price or pool figures for it right now, so Rent Back leaves it alone', trim > 0 ? 'The deposit above today\'s rent minimum still comes back to you' : 'Its deposit is already at today\'s minimum'], trim)

  if (valueUsd < KEEP_VALUE_USD) {
    if (m.liquidityUsd < DEAD_LIQUIDITY_USD)
      return out('close', 'dead', [`Only ${usd(m.liquidityUsd)} of liquidity left in its pools`, `Your ${m.symbol} is worth ${usd(valueUsd)}`], h.lamports, true)
    if (m.volume24hUsd < 1)
      return out('close', 'stale', ['No trades in the last 24 hours', `Your ${m.symbol} is worth ${usd(valueUsd)}`], h.lamports, true)
  }
  if (m.volume24hUsd < FADING_VOLUME_USD || m.liquidityUsd < DEAD_LIQUIDITY_USD * 10)
    return out('sell', 'fading', [`${usd(m.volume24hUsd)} traded in 24 hours, ${usd(m.liquidityUsd)} of liquidity`, `Your ${m.symbol} is worth ${usd(valueUsd)}: sell while there's a buyer`], h.lamports)
  const why = [`${usd(m.volume24hUsd)} traded in 24 hours`, `Worth ${usd(valueUsd)}`]
  if (trim > 0) why.push('Its deposit is above today\'s rent minimum: the extra comes back, the token stays')
  return out('keep', 'live', why, trim)
}

/** Totals. withOptIn: false leaves out grades the user has to tick (the default cleanup). */
export function solBack(grades: Grade[], { withOptIn = true } = {}) {
  let closeLamports = 0, trimLamports = 0, sellLamports = 0
  for (const g of grades) {
    if (!withOptIn && g.optIn) continue
    if (g.action === 'close') closeLamports += g.lamportsBack
    else if (g.action === 'keep') trimLamports += g.lamportsBack
    else if (g.action === 'sell') sellLamports += g.lamportsBack
  }
  return { closeLamports, trimLamports, sellLamports, totalLamports: closeLamports + trimLamports }
}

const DEAD_LABELS: Label[] = ['dead', 'stale', 'unlisted', 'spam']

/** How many of the tokens the wallet still holds are dead, stale, unlisted or spam. NFTs and empty accounts are left out. */
export function deadShare(grades: Pick<Grade, 'label' | 'holding'>[]) {
  const held = grades.filter((g) => g.holding.rawAmount !== '0' && g.label !== 'nft')
  return { dead: held.filter((g) => DEAD_LABELS.includes(g.label)).length, held: held.length }
}
