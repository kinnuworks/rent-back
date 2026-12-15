import { StatusBar } from 'expo-status-bar'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { address, compileTransaction, type Blockhash } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useLocalSearchParams } from 'expo-router'
import { formatError } from '../utils/format-error'
import { gradeWallet } from '../core/run.ts'
import { PROXY_URL, solUsd } from '../core/market.ts'
import { coingeckoLamports, sellQuote, shortfall, WARN_SHORTFALL, type SellQuote } from '../core/sell.ts'
import { rpcFor, useNetwork } from '../core/network.tsx'
import { deadShare, solBack, type Grade } from '../core/grade.ts'
import { sigText } from '../core/sig.ts'
import { batch, buildMessage, createNoopSigner, steps } from '../core/plan.ts'
import { rpc } from '../core/scan.ts'
import { requestWidgetUpdate } from 'react-native-android-widget'
import { PantryWidget } from '../widget/PantryWidget.tsx'
import { loadPantry, savePantry, summarize } from '../widget/pantry.ts'
import { askToAlert, postAlert } from '../widget/notify.ts'
import { refreshPantry } from '../widget/refresh.ts'
import { spamAlert } from '../core/alert.ts'

// A busy public wallet, read-only, so the first screen shows real graded data before anyone connects.
const SAMPLE = '3iQrz4D75VyXTEEJPXQcXha114D9wcTJKJ7aHuVM1Fyp'
const sol = (l: number) => (l / 1e9).toFixed(l >= 1e8 ? 2 : 4)
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`
const PRACTICE_KEY = 'practice-copies:'
const TITLES = { close: 'Close', sell: 'Sell first', keep: 'Keep', skip: "Can't touch" } as const
const BLURB = {
  close: 'Dead, spam or empty. Closing returns the whole deposit.',
  sell: 'Still worth $1 or more. Sell it for SOL first (Jupiter quote, checked against the Coingecko price), then close it.',
  keep: 'Alive. The token stays; any deposit above today’s rent minimum comes back.',
  skip: 'Frozen by the issuer.',
} as const

type Result = Awaited<ReturnType<typeof gradeWallet>>
type Offer = { g: Grade; q: SellQuote | null; cg: number; gap: number | null; why?: string; on: boolean }

export default function Home() {
  const { account, connect, disconnect, signAndSendTransactions } = useMobileWallet()
  const [target, setTarget] = useState<string>(SAMPLE)
  // rentback://?wallet=<address> opens any wallet read-only (from a link, a QR scan or another app)
  const { wallet: linked } = useLocalSearchParams<{ wallet?: string }>()
  useEffect(() => { if (linked && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(linked)) setTarget(linked) }, [linked])
  const [typed, setTyped] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<string[]>([])
  const [offers, setOffers] = useState<Offer[] | null>(null)
  const [usd, setUsd] = useState<number | null>(null)
  const { network, setNetwork } = useNetwork()
  const [copies, setCopies] = useState<Record<string, string | null> | null>(null)
  const rpcUrl = rpcFor(network)
  const explorer = (s: string) => `https://solscan.io/tx/${s}${network === 'devnet' ? '?cluster=devnet' : ''}`

  const latest = useRef('')
  const load = useCallback(async (owner: string) => {
    // The sent list survives the re-read right after a cleanup; it clears when another wallet loads.
    if (latest.current !== owner) setSent([])
    latest.current = owner
    setBusy('Reading the wallet and Coingecko data…'); setError(null); setExcluded(new Set()); setOffers(null)
    try {
      const r = await gradeWallet(owner, rpcUrl, undefined, network === 'devnet' ? copies ?? {} : undefined)
      if (owner !== latest.current) return
      setResult(r)
      // tokens with no Coingecko pool may be LP or vault tokens: left out until ticked
      setExcluded(new Set(r.grades.filter((g) => g.optIn).map((g) => g.holding.account)))
      solUsd().then(setUsd, () => setUsd(null))
      const isMine = !!account && account.address.toString() === owner
      // The widget follows your own wallet once you connect one (a practice wallet too); before that, the sample.
      if (network === 'mainnet' || isMine) {
        const prev = await loadPantry()
        if (isMine || !prev?.mine) {
          const p = summarize(owner, isMine, r.grades, prev, network === 'devnet' ? { network, copies: copies ?? {} } : { network })
          await savePantry(p)
          await requestWidgetUpdate({ widgetName: 'Pantry', renderWidget: () => <PantryWidget p={p} /> }).catch(() => {})
        }
      }
    } catch (e) { setError(formatError(e)); setResult(null) } finally { setBusy(null) }
  }, [rpcUrl, network, copies, account])

  useEffect(() => { if (network === 'mainnet' || copies) void load(target) }, [target, load, network, copies])
  // Back in practice mode with a wallet that already got practice tokens: pick up its saved copies list.
  useEffect(() => {
    if (network !== 'devnet' || !account || copies) return
    const owner = account.address.toString()
    AsyncStorage.getItem(PRACTICE_KEY + owner).then((v) => { if (v) { setCopies(JSON.parse(v)); setTarget(owner) } }, () => {})
  }, [network, account, copies])
  // A different wallet (or none) drops the last wallet's practice copies; the effect above then loads this one's saved list.
  const accountKey = account?.address.toString() ?? ''
  useEffect(() => { setCopies(null); setResult(null) }, [accountKey])
  useEffect(() => { if (account) { setTarget(account.address.toString()); void askToAlert().catch(() => {}) } }, [account])

  const chosen = useMemo(() => (result?.grades ?? []).filter((g) => !excluded.has(g.holding.account)), [result, excluded])
  const totals = useMemo(() => solBack(chosen), [chosen])
  // Opt-in tokens on screen but not ticked: the wallet isn't clean, the user just hasn't chosen them.
  const waiting = (result?.grades ?? []).some((g) => g.optIn && excluded.has(g.holding.account))
  // The button acts only when the result on screen is this connected wallet's own, not a slower earlier load.
  const mine = !!account && account.address.toString() === target && result?.owner === target

  async function getItBack() {
    if (!result || !account) return
    setBusy('Building and checking the transactions…'); setError(null)
    try {
      const owner = createNoopSigner(address(target))
      const batches = batch(steps(chosen, owner), owner)
      const { value: bh, context } = await rpc(rpcUrl, 'getLatestBlockhash', [{ commitment: 'confirmed' }])
      const lifetime = { blockhash: bh.blockhash as Blockhash, lastValidBlockHeight: BigInt(bh.lastValidBlockHeight) }
      const txs = batches.map((b) => compileTransaction(buildMessage(owner, b, lifetime)))
      setBusy(`Approve ${txs.length} transaction${txs.length > 1 ? 's' : ''} in your wallet…`)
      const sigs = await signAndSendTransactions(txs, BigInt(context.slot))
      setSent((sigs as unknown as (Uint8Array | string)[]).map(sigText))
      setBusy('Sent. Re-reading the wallet…')
      await new Promise((r) => setTimeout(r, 4000))
      await load(target)
    } catch (e) { setError(formatError(e)) } finally { setBusy(null) }
  }

  async function quoteSells(items: Grade[]) {
    setBusy(`Getting Jupiter quotes for ${items.length} token${items.length > 1 ? 's' : ''}…`); setError(null)
    try {
      const usd = await solUsd()
      const out: Offer[] = []
      for (const g of items) {
        const cg = g.market ? coingeckoLamports(g.holding.uiAmount, g.market.priceUsd, usd) : 0
        try {
          const q = await sellQuote(g.holding, target)
          const gap = shortfall(q.outLamports, cg)
          out.push({ g, q, cg, gap, on: gap === null || gap <= WARN_SHORTFALL })
        } catch (e) { out.push({ g, q: null, cg, gap: null, why: formatError(e), on: false }) }
      }
      setOffers(out)
    } catch (e) { setError(formatError(e)) } finally { setBusy(null) }
  }

  async function sellChosen() {
    const picked = (offers ?? []).filter((o) => o.on && o.q)
    if (!picked.length) return
    setBusy(`Approve ${picked.length} swap${picked.length > 1 ? 's' : ''} in your wallet…`); setError(null)
    try {
      const { context } = await rpc(rpcUrl, 'getLatestBlockhash', [{ commitment: 'confirmed' }])
      const sigs = await signAndSendTransactions(picked.map((o) => o.q!.tx), BigInt(context.slot))
      setSent((sigs as unknown as (Uint8Array | string)[]).map(sigText)); setOffers(null)
      setBusy('Sold. Re-reading the wallet: the emptied accounts move to Close…')
      await new Promise((r) => setTimeout(r, 5000))
      await load(target)
    } catch (e) { setError(formatError(e)) } finally { setBusy(null) }
  }

  async function practice() {
    if (!account) return
    setBusy('Sending practice tokens to your devnet wallet…'); setError(null)
    try {
      const r = await fetch(`${PROXY_URL}/api/practice?wallet=${account.address.toString()}`, { method: 'POST' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? `practice failed (${r.status})`)
      const owner = account.address.toString()
      // Which real token each practice copy stands for. Kept on the phone so the wallet can be graded again later.
      const prev = JSON.parse((await AsyncStorage.getItem(PRACTICE_KEY + owner)) ?? '{}')
      const map = { ...prev, ...Object.fromEntries(j.tokens.map((t: { mint: string; copyOf: string | null }) => [t.mint, t.copyOf])) }
      await AsyncStorage.setItem(PRACTICE_KEY + owner, JSON.stringify(map))
      setCopies(map)
      setTarget(owner)
    } catch (e) { setError(formatError(e)) } finally { setBusy(null) }
  }

  // A junk airdrop lands one unlisted token; the widget's own refresh then finds it and posts the spam alert.
  async function junk() {
    if (!account || !copies) return
    setBusy('Airdropping a junk token to your devnet wallet…'); setError(null)
    try {
      const owner = account.address.toString()
      const r = await fetch(`${PROXY_URL}/api/practice?wallet=${owner}&kind=junk`, { method: 'POST' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? `airdrop failed (${r.status})`)
      const map = { ...copies, ...Object.fromEntries(j.tokens.map((t: { mint: string; copyOf: string | null }) => [t.mint, t.copyOf])) }
      await AsyncStorage.setItem(PRACTICE_KEY + owner, JSON.stringify(map))
      const prev = await loadPantry()
      if (prev?.wallet === owner) {
        setBusy('Junk token landed. Running the widget\'s refresh…')
        const next = await refreshPantry({ ...prev, copies: map })
        await requestWidgetUpdate({ widgetName: 'Pantry', renderWidget: () => <PantryWidget p={next} /> }).catch(() => {})
        const a = spamAlert(next)
        if (a) await postAlert(a)
      }
      setCopies(map)
    } catch (e) { setError(formatError(e)) } finally { setBusy(null) }
  }

  const groups = (['close', 'sell', 'keep', 'skip'] as const).map((a) => ({ a, items: (result?.grades ?? []).filter((g) => g.action === a) }))
  const symMints = new Map<string, Set<string>>()
  for (const g of result?.grades ?? []) { const sym = g.market?.symbol; if (sym) symMints.set(sym, (symMints.get(sym) ?? new Set()).add(g.holding.mint)) }
  const mintCount = new Map<string, number>()
  for (const g of result?.grades ?? []) mintCount.set(g.holding.mint, (mintCount.get(g.holding.mint) ?? 0) + 1)

  return (
    <ScrollView className="flex-1 bg-white dark:bg-black" contentContainerClassName="px-5 pt-14 pb-16">
      <Text className="text-3xl font-extrabold text-gray-900 dark:text-white">Rent Back</Text>
      <Text className="text-base text-gray-600 dark:text-gray-300 mb-4">Dead tokens out, SOL back.</Text>

      <View className="flex-row gap-2 mb-3">
        {account ? (
          <Pressable onPress={() => void disconnect()} className="bg-gray-200 dark:bg-gray-800 px-4 py-3 rounded-xl">
            <Text className="text-gray-900 dark:text-white font-semibold">Disconnect {short(account.address.toString())}</Text>
          </Pressable>
        ) : (
          <Pressable testID="connect" onPress={() => void connect().catch((e) => setError(formatError(e)))} className="bg-blue-600 px-4 py-3 rounded-xl">
            <Text className="text-white font-bold">Connect wallet</Text>
          </Pressable>
        )}
        <Pressable testID="network" onPress={() => { setCopies(null); setResult(null); setTarget(SAMPLE); setNetwork(network === 'mainnet' ? 'devnet' : 'mainnet') }} className="bg-gray-200 dark:bg-gray-800 px-4 py-3 rounded-xl">
          <Text className="text-gray-900 dark:text-white">{network === 'mainnet' ? 'Practice on devnet' : 'Back to mainnet'}</Text>
        </Pressable>
        {target !== SAMPLE && network === 'mainnet' ? (
          <Pressable onPress={() => setTarget(SAMPLE)} className="bg-gray-200 dark:bg-gray-800 px-4 py-3 rounded-xl">
            <Text className="text-gray-900 dark:text-white">Sample wallet</Text>
          </Pressable>
        ) : null}
      </View>

      {network === 'devnet' ? (
        <View className="rounded-2xl bg-amber-100 dark:bg-amber-900 p-4 mb-4">
          <Text className="font-bold text-gray-900 dark:text-white">Practice mode (devnet)</Text>
          <Text className="text-gray-700 dark:text-gray-200 mt-1">Connect a devnet wallet (the Fake Wallet works). We send it four practice tokens, each a copy of a real token graded from that token's Coingecko data, and 0.02 devnet SOL for fees. Then clean it up for real.</Text>
          {account && !copies ? (
            <Pressable testID="practice" onPress={() => void practice()} className="bg-amber-600 mt-3 px-4 py-3 rounded-xl items-center">
              <Text className="text-white font-bold">Send me practice tokens</Text>
            </Pressable>
          ) : null}
          {account && copies ? (
            <>
              <Text className="text-gray-700 dark:text-gray-200 mt-3">Spam alerts: an airdrop of a token no exchange lists sets off the same alert your own wallet gets on the lock screen.</Text>
              <Pressable testID="junk" onPress={() => void junk()} className="bg-amber-600 mt-2 px-4 py-3 rounded-xl items-center">
                <Text className="text-white font-bold">Airdrop me a junk token</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      ) : null}

      <View className="flex-row gap-2 mb-4">
        <TextInput value={typed} onChangeText={setTyped} placeholder="Look up any wallet address" autoCapitalize="none" autoCorrect={false}
          className="flex-1 border border-gray-300 dark:border-gray-700 rounded-xl px-3 py-2 text-gray-900 dark:text-white" placeholderTextColor="#888" />
        <Pressable onPress={() => { const t = typed.trim() || target; if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t)) setError('That is not a Solana wallet address.'); else if (t === target) void load(t); else setTarget(t) }} className="bg-gray-900 dark:bg-white px-4 py-3 rounded-xl">
          <Text className="text-white dark:text-black font-semibold">Check</Text>
        </Pressable>
      </View>

      {network === 'devnet' && !copies ? null : <Text className="text-xs text-gray-500 mb-1">
        {network === 'devnet' ? 'Practice wallet on devnet' : target === SAMPLE ? 'Sample: a busy public trader wallet, read-only' : mine ? 'Your wallet' : 'Read-only'} · {short(target)}
      </Text>}

      {busy ? (
        <View className="flex-row items-center gap-2 my-6"><ActivityIndicator /><Text className="text-gray-700 dark:text-gray-300">{busy}</Text></View>
      ) : null}
      {error ? <Text className="text-red-600 my-3">{error}</Text> : null}

      {result && !busy ? (
        <View>
          {result.grades.some((g) => g.label === 'seeker') ? (
            <View testID="seeker" className="rounded-xl bg-violet-100 dark:bg-violet-900 px-4 py-2 mb-3">
              <Text className="text-violet-900 dark:text-violet-100 font-semibold">Seeker wallet: it holds a Seeker Genesis Token, which Rent Back never touches.</Text>
            </View>
          ) : null}
          <View className="rounded-2xl bg-gray-100 dark:bg-gray-900 p-4 mb-4">
            {totals.totalLamports === 0 ? (
              <Text testID="nothing-back" className="text-2xl font-bold text-gray-900 dark:text-white">{sent.length ? 'All clean.' : waiting ? 'Nothing chosen yet.' : 'Nothing to take back: no dead, spam or empty token accounts in this wallet.'}</Text>
            ) : null}
            {totals.totalLamports > 0 ? <Text testID="total" className="text-4xl font-extrabold text-gray-900 dark:text-white">{sol(totals.totalLamports)} SOL back</Text> : null}
            {usd && totals.totalLamports > 0 ? <Text className="text-gray-600 dark:text-gray-300">about ${((totals.totalLamports / 1e9) * usd).toFixed(2)} at Coingecko's SOL price</Text> : null}
            {totals.totalLamports > 0 ? <Text className="text-gray-600 dark:text-gray-300 mt-1">
              {(() => {
                const closing = groups[0].items.filter((g) => !excluded.has(g.holding.account))
                const empty = closing.filter((g) => g.label === 'empty').length
                const close = `${sol(totals.closeLamports)} from closing ${closing.length} account${closing.length === 1 ? '' : 's'}${empty ? ` (${empty} already empty)` : ''}`
                return totals.trimLamports > 0 ? `${close} · ${sol(totals.trimLamports)} from tokens you keep, whose deposits are above today's rent` : close
              })()}
            </Text> : null}
            {(() => { const d = deadShare(result.grades); return d.held && d.dead ? <Text testID="dead-share" className="text-gray-600 dark:text-gray-300 mt-1">{d.dead} of the {d.held} tokens it still holds are dead, unlisted or spam</Text> : null })()}
            {mine && totals.totalLamports > 0 ? (
              <Pressable testID="get-back" onPress={() => void getItBack()} className="bg-green-600 mt-3 px-4 py-3 rounded-xl items-center">
                <Text className="text-white font-bold text-lg">Get {sol(totals.totalLamports)} SOL back</Text>
              </Pressable>
            ) : !mine && totals.totalLamports > 0 ? (
              <Text className="text-gray-500 mt-2">Connect this wallet to get it back.</Text>
            ) : totals.totalLamports === 0 && sent.length ? (
              <Text className="text-gray-500 mt-2">Cleaned up: the SOL from those accounts is back in this wallet.</Text>
            ) : totals.totalLamports === 0 && waiting ? (
              <Text className="text-gray-500 mt-2">Tokens no exchange lists are left out until you tick them, because LP and vault tokens look the same. Tap one below to include it.</Text>
            ) : totals.totalLamports === 0 ? (
              <Text className="text-gray-500 mt-2">{network === 'devnet' ? 'Tap Airdrop me a junk token to see what happens when spam lands.' : 'Tap Sample wallet to see a busy one, or Practice on devnet to get tokens to clean up.'}</Text>
            ) : null}
            {sent.map((s) => (
              <Text key={s} onPress={() => void Linking.openURL(explorer(s))} className="text-blue-600 mt-2">Sent: {short(s)} on Solscan</Text>
            ))}
          </View>

          {groups.map(({ a, items }) => items.length ? (
            <View key={a} className="mb-5">
              <Text className="text-xl font-bold text-gray-900 dark:text-white">{TITLES[a]} · {(() => { const on = items.filter((g) => !excluded.has(g.holding.account)).length; return on === items.length ? items.length : `${on} of ${items.length}` })()}</Text>
              <Text className="text-gray-500 mb-2">{BLURB[a]}</Text>
              {items.slice(0, 60).map((g) => <Row key={g.holding.account} g={g} namesake={(symMints.get(g.market?.symbol ?? '')?.size ?? 0) > 1} twin={(mintCount.get(g.holding.mint) ?? 0) > 1} off={excluded.has(g.holding.account)}
                onToggle={g.action === 'close' || g.action === 'keep' ? () => setExcluded((s) => { const n = new Set(s); n.has(g.holding.account) ? n.delete(g.holding.account) : n.add(g.holding.account); return n }) : undefined} />)}
              {items.length > 60 ? <Text className="text-gray-500">and {items.length - 60} more</Text> : null}
              {a === 'sell' && mine && network === 'mainnet' && !offers ? (
                <Pressable testID="quote-sells" onPress={() => void quoteSells(items)} className="bg-blue-600 mt-3 px-4 py-3 rounded-xl items-center">
                  <Text className="text-white font-bold">Get sell quotes</Text>
                </Pressable>
              ) : null}
              {a === 'sell' && offers ? (
                <View className="mt-3 rounded-2xl border border-gray-200 dark:border-gray-800 p-3">
                  {offers.map((o) => (
                    <Pressable key={o.g.holding.account} disabled={!o.q} onPress={() => setOffers((l) => l!.map((x) => x === o ? { ...x, on: !x.on } : x))} className={`py-2 border-b border-gray-100 dark:border-gray-900 ${o.on ? '' : 'opacity-50'}`}>
                      <Text className="font-semibold text-gray-900 dark:text-white">{o.g.market?.symbol ?? short(o.g.holding.mint)} {o.q ? `→ ${sol(o.q.outLamports)} SOL` : ''}</Text>
                      <Text className="text-xs text-gray-500">
                        {o.q ? `Jupiter via ${o.q.route || 'best route'} · Coingecko value ${sol(o.cg)} SOL` : `Can't sell: ${o.why}`}
                        {o.gap !== null && o.gap > WARN_SHORTFALL ? ` · pays ${Math.round(o.gap * 100)}% less than Coingecko's price, left out (tap to include)` : ''}
                      </Text>
                    </Pressable>
                  ))}
                  <Pressable testID="sell" onPress={() => void sellChosen()} className="bg-green-600 mt-3 px-4 py-3 rounded-xl items-center">
                    <Text className="text-white font-bold">Sell {offers.filter((o) => o.on && o.q).length} for {sol(offers.filter((o) => o.on && o.q).reduce((t, o) => t + o.q!.outLamports, 0))} SOL</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null)}
          <Text className="text-xs text-gray-500 mt-4">Prices, liquidity, volume and token checks: data from CoinGecko (coingecko.com). Accounts: Solana {network === 'devnet' ? 'devnet (practice)' : 'mainnet'}.</Text>
        </View>
      ) : null}
      <StatusBar style="auto" />
    </ScrollView>
  )
}

// twin: the wallet has more than one account for this token, so the row names its account to tell them apart.
// namesake: another token in this wallet uses the same symbol, so the row shows its mint address.
function Row({ g, namesake, twin, off, onToggle }: { g: Grade; namesake?: boolean; twin?: boolean; off: boolean; onToggle?: () => void }) {
  const m = g.market as (Grade['market'] & { imageUrl?: string | null }) | null
  return (
    <Pressable onPress={onToggle} className={`flex-row items-center gap-3 py-2 border-b border-gray-100 dark:border-gray-900 ${off ? 'opacity-40' : ''}`}>
      {m?.imageUrl ? <Image source={{ uri: m.imageUrl }} className="w-8 h-8 rounded-full" /> : <View className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-800" />}
      <View className="flex-1">
        <Text className="font-semibold text-gray-900 dark:text-white">{m?.symbol ?? short(g.holding.mint)}{namesake ? <Text className="text-gray-500 font-normal"> ({short(g.holding.mint)})</Text> : null} <Text className="text-gray-500 font-normal">{g.label}</Text></Text>
        <Text className="text-gray-500 text-xs">{[...(twin ? [`one of several accounts for this token: ${short(g.holding.account)}`] : []), ...g.reasons].join(' · ')}</Text>
      </View>
      <View className="items-end">
        <Text className="text-gray-900 dark:text-white">{g.lamportsBack ? `+${sol(g.lamportsBack)}` : ''}</Text>
        {onToggle ? <Text className="text-xs text-gray-500">{off ? (g.optIn ? 'tap to include' : 'skipped') : 'tap to skip'}</Text> : null}
      </View>
    </Pressable>
  )
}
