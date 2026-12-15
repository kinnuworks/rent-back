# Rent Back

![Rent Back: dead tokens out, SOL back](docs/img/hero.png)

Rent Back is an Android app for Solana phones. It grades every token in your wallet with Coingecko data and gets back the SOL locked in the accounts you no longer need. On a Seeker it recognises the Seeker Genesis Token, shows a Seeker badge and never touches the token, and the lookup box takes .skr names such as alice.skr.

Every token account on Solana holds a SOL deposit (Solana calls it rent). Wallets that have traded memecoins or caught airdrops hold dozens of these accounts: a few live tokens, plus dead ones, spam and empty accounts. Rent Back reads them all and sorts each token:

- **Close**: empty, spam (Coingecko flags it as a honeypot), dead (under $100 of liquidity left) or listed on no DEX at all. The token is burned, the account closed, the whole deposit comes back.
- **Sell first**: still worth a dollar or more. Rent Back gets a Jupiter quote for each one and sets it against the Coingecko price. A swap that pays more than 15% under that price is left out unless you tick it. You approve the sells once, and the emptied accounts move to Close. Rent Back never burns a token worth a dollar or more, unless Coingecko flags it as a honeypot (a token nobody can sell, so its price means nothing).
- **Keep**: alive. The token stays, and the part of its deposit above today's lower rent minimum comes back (Solana cut rent in September 2026 under [SIMD-0437](https://docs.raydium.io/solana-fundamentals/rent-and-reclaimable-rent); the Token Program's new [WithdrawExcessLamports](https://solana.com/docs/tokens/advanced/withdraw-excess-lamports) instruction returns the difference without closing the account).

One approval in your wallet sends the whole cleanup.

**Walkthrough (2:44, one take on Android):** [youtu.be/qzWOwCtr2eY](https://youtu.be/qzWOwCtr2eY). **APK:** [latest release](https://github.com/kinnuworks/rent-back/releases/latest). **Try it in 30 seconds:** install the APK, open it, and the first screen shows a real public wallet already graded. Tap **Practice on devnet**, connect any devnet wallet (Solana Mobile's Fake Wallet works), tap **Send me practice tokens**, then **Get … SOL back** and approve.

**dApp Store:** the APK is signed with Rent Back's own release key; the listing details are in [docs/DAPP_STORE.md](docs/DAPP_STORE.md). **Proof:** a cleanup signed in a wallet and confirmed on devnet ([transaction](https://explorer.solana.com/tx/5Es2q82r5n7hPwqtWSRJy8PqcUGc5TQ6YoXBK5Za3aAA4omtNSWVYC72xJtxqvtCJ986WLohrVHnd33QGeVqV9ZD?cluster=devnet)), and the back-test and break test in [Evidence](#evidence).

<p>
<img src="docs/img/core-loop.gif" width="260" alt="Opening the app: a public trader wallet is read and graded with Coingecko data, then the Close list scrolls">
<img src="docs/img/sample-graded.png" width="260" alt="A public trader wallet graded: SOL back, then Close, Sell first and Keep">
<img src="docs/img/practice-graded.png" width="260" alt="Practice mode on devnet: four practice tokens graded from Coingecko data">
<img src="docs/img/widget.png" width="260" alt="The home-screen widget showing the SOL waiting in a wallet">
<img src="docs/img/skr-lookup.png" width="260" alt="A .skr name looked up: alice.skr graded read-only, with the Seeker badge">
<img src="docs/img/alert.png" width="260" alt="The spam alert after a junk airdrop in practice mode">
</p>

## Check it yourself

- A real cleanup, signed in the Fake Wallet through Mobile Wallet Adapter from practice mode on devnet: [closeAccount, burnChecked, closeAccount, finalized](https://explorer.solana.com/tx/5Es2q82r5n7hPwqtWSRJy8PqcUGc5TQ6YoXBK5Za3aAA4omtNSWVYC72xJtxqvtCJ986WLohrVHnd33QGeVqV9ZD?cluster=devnet). The wallet's SOL went up by 0.00150395 after the 5,000-lamport fee.
- Coingecko data as the app gets it, through our proxy: [BONK on /api/market](https://rent-back-proxy.vercel.app/api/market?mints=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263).
- Every check: `./check.sh` (grading rules, mainnet simulations of the cleanup transactions, the proxy against the live Coingecko API, the devnet practice flow, a Seeker Genesis Token holder on mainnet).

## Evidence

> Evidence, stated plainly: no real users yet; it was built for this hackathon. Instead: a back-test on 60 Solana trader wallets with Coingecko onchain data against the wallets' own state and CoinGecko Research's failed-token rate, test transactions from wallets we control on devnet, and our own break test of the cleanup (tests that try to make it burn a live token or overrun a transaction). Each one reruns from the repo with one command.

**Claim:** Rent Back returns SOL from a typical active trader wallet.
- Evidence type: Back-test on public data (Solana mainnet token accounts and Coingecko onchain token data, 15 Dec 2026), not real users.
- Data: 60 wallets taken from the trade lists of the 20 trending Solana pools on Coingecko (3 per pool, seed 20261215; 9 bot wallets holding over 150 tokens skipped; 0 failed scans). Snapshot [evidence/data/wallets-snapshot.json](evidence/data/wallets-snapshot.json), SHA-256 f7af6c31…3dc732. Baseline: the wallet's own state, 0 SOL back without a cleanup.
- Result: median 0.0222 SOL per wallet (95% interval 0.0134 to 0.0486). Of that, 0.0149 comes from closing accounts and 0.0021 from trimming tokens you keep (medians). 58 of the 60 wallets get something back.
- Rerun: `node --env-file=proxy/.env.local evidence/replay.ts` at commit 10112df (reuses the snapshot, no API calls; the first run, at d61d417, gave 0.0218 before dust with a live market was moved from Sell first to Keep). Limits: one day's snapshot, prices at that moment; tokens no exchange lists are opt-in in the app, so they are left out of the median.

**Claim:** about a quarter of the tokens active traders still hold are dead, unlisted or spam.
- Evidence type: Back-test on public data (same snapshot), not real users.
- Data: 1,399 tokens with a balance in the same 60 wallets. Baseline: CoinGecko Research, [53.2% of tokens tracked on GeckoTerminal have failed](https://www.coingecko.com/research/publications/how-many-cryptocurrencies-failed) (Jan 2026).
- Result: 344 of 1,399, 24.6% (95% interval 22.4% to 26.9%), graded by the app's own code.
- Rerun: same command and commit. Limits: this counts tokens still sitting in active wallets, not every token ever launched, so it is lower than the base rate.

**Claim:** a cleanup signed in a real wallet lands on a real cluster.
- Evidence type: Test transactions from wallets we control (addresses listed), not real users.
- System: Solana devnet, Solana Mobile's Fake Wallet through Mobile Wallet Adapter, wallet 2W1mTWGXjY2FHaF9Zmf4JB7fFWzzpjYtJuVsDrkTUCwS (ours), 1 transaction on 15 Dec 2026.
- Result: [finalized with no error](https://explorer.solana.com/tx/5Es2q82r5n7hPwqtWSRJy8PqcUGc5TQ6YoXBK5Za3aAA4omtNSWVYC72xJtxqvtCJ986WLohrVHnd33QGeVqV9ZD?cluster=devnet): closeAccount, burnChecked, closeAccount; the wallet's SOL went up by 0.00150395 after the 5,000-lamport fee.
- Rerun: install the APK, tap Practice on devnet, Send me practice tokens, then Get … SOL back. Limits: devnet; the mainnet transactions are checked by simulation in `./check.sh`, not sent.

**Claim:** the cleanup can't be pushed into burning something valuable or into a transaction too big to send.
- Evidence type: Our own break test (we tried to make it fail), not real users.
- What we tried: 27 cases in `./check.sh`: a token worth $1 or more, a honeypot that shows a price, an NFT or Seeker Genesis Token with no pool, an account another app can close, trimming wrapped SOL, a wallet with over 200 accounts (every batch simulated on mainnet), an unreadable Coingecko price, a token Coingecko lists with no price, pool or volume figure, wrapped SOL with no Coingecko row, and 18 fake "swaps". Eight attack around the swap: one built for someone else, one calling an unknown program, a plain SOL transfer, a SOL transfer next to a real Jupiter call, a token Approve or SetAuthority, a wrapped-SOL close paid to someone else, a token account opened for another wallet at the owner's cost, and one with no Jupiter call. Ten tamper with the swap itself: a second hidden swap, a priority fee over 0.002 SOL, a token account for a mint outside the swap, a payout to an account that isn't closed back to the owner, a platform fee account, a different source account, a different amount, a 100% slippage, a lower quote than the screen shows, and an unknown Jupiter instruction.
- Result: 27 of 27 hold. Seven of them were added after two bug checks by a separate tester, in a fresh clone, got a plain 5 SOL transfer and then an owner-paid token account for another wallet past the swap guard; the guard now accepts only Jupiter's own bookkeeping around the swap (fixed 15 Dec). Eleven more came from a security review on 15 Dec: a token with no Coingecko price was read as $0 and could be burned (now kept), and the guard now also reads the swap's lookup tables and checks the Jupiter route against the quote on screen. A third bug check found wrapped SOL with no Coingecko row graded as a burn, which the token program would refuse; it is now kept (fixed 15 Dec). A fourth bug check found tokens worth under $1 whose market still trades sent to Sell first, against the rule above; they are now kept, which moved the back-test median from 0.0218 to 0.0222 SOL (fixed 16 Dec). A fifth found two more, both fixed on 16 Dec: a spam token whose name held a link with an uncommon domain ending (claim-sol.live) reached the lock-screen alert, and junk requests could use up the practice faucet's hourly slots. Testing on the phone found four more bugs, all fixed on 15 Dec: a held Seeker Genesis Token showed as "can't touch" instead of being named, the alert said "0.000 SOL", sent links showed raw bytes, and a newly connected wallet showed the previous wallet's practice tokens.
- Rerun: `./check.sh`. Limits: these are our own cases; a wallet may hold Token-2022 extensions we didn't try.

Limits, in numbers: zero real users; a 60-wallet sample from one day (interval 0.0134 to 0.0486 SOL); one devnet transaction. The next real test is a forward run: the same 60 wallets re-read in a week. If their median falls under 0.01 SOL, the claim that a typical wallet has SOL waiting no longer holds.

## How Coingecko API is used

All market data comes from Coingecko's onchain API, called through a small proxy so no key ships in the app ([proxy/lib/cg.ts](proxy/lib/cg.ts)):

- `GET /onchain/networks/solana/tokens/multi/{addresses}`: price, total pool liquidity and 24-hour volume for up to 30 tokens per call. This decides Close, Sell first or Keep ([app/src/core/grade.ts](app/src/core/grade.ts)).
- `GET /onchain/networks/solana/tokens/{address}/info`: the honeypot flag, mint and freeze authority, holder count and GeckoTerminal score. A honeypot is graded as spam whatever price it shows.
- `GET /onchain/networks/solana/tokens/{address}/pools` and `GET /onchain/networks/solana/pools/{pool}/ohlcv/day`: tap Price history on a token and its deepest pool's last 180 days of daily candles show how far it fell and when it peaked, for example "Coingecko: down 65.5% from its high of $0.00000515 on 5 Jul" for BONK on 15 Dec, plus when it last traded if that was days ago ([proxy/lib/history.ts](proxy/lib/history.ts)).
- Every screen and the widget that show this data say "data from CoinGecko".

## How Solana Mobile is used

- Built from the official `expo-kit-uniwind` template (`npx solana-mobile@latest create`), native Android, no web view.
- Ready for the Solana dApp Store: the APK is signed with Rent Back's own release key, and the listing details and publishing steps are in [docs/DAPP_STORE.md](docs/DAPP_STORE.md).
- Mobile Wallet Adapter connects the wallet and signs the cleanup: every batch goes to the wallet in one `signAndSendTransactions` request ([app/src/app/index.tsx](app/src/app/index.tsx)).
- The transactions burn and close accounts and call WithdrawExcessLamports on the Token and Token-2022 programs, packed under Solana's 1,232-byte limit and checked by simulation ([app/src/core/plan.ts](app/src/core/plan.ts)).
- A home-screen widget shows how much SOL is waiting and refreshes every 30 minutes ([app/src/widget](app/src/widget)).
- When that refresh finds new spam or unlisted tokens in your own wallet, it posts a lock-screen alert naming them ([app/src/core/alert.ts](app/src/core/alert.ts)). In practice mode, **Airdrop me a junk token** drops a token no exchange lists into your devnet wallet and runs the same refresh, so you can see the alert yourself.
- A wallet that holds a Seeker Genesis Token gets a Seeker badge, and the token is never closed or burned. It is recognised the way Solana Mobile's own package does it: a Token-2022 mint whose group member and metadata pointer both name the SGT group ([app/src/core/scan.ts](app/src/core/scan.ts)).
- The lookup box takes a Seeker .skr name as well as an address: type `alice.skr` and the proxy resolves it to its wallet on mainnet with Solana Mobile's [skr-domain](https://www.npmjs.com/package/@solana-mobile/skr-domain) package ([proxy/lib/skr.ts](proxy/lib/skr.ts)), then the app grades that wallet read-only.

## Setup

```bash
# proxy (Vercel)
cd proxy && npm install && cp .env.example .env.local   # add your Coingecko key
# app
cd app && npm install && cp .env.example .env.local      # point EXPO_PUBLIC_PROXY_URL at your proxy
npx expo prebuild -p android && cd android && ./gradlew assembleRelease
```

Tests: `./check.sh` runs the grading rules, live mainnet simulations of the cleanup transactions, the proxy against the real Coingecko API, and the devnet practice flow.

## What doesn't work yet

- Sells go through Jupiter on mainnet only. Jupiter has no devnet, so practice mode covers closing and trimming but not selling.
- The widget and the spam alert refresh at most every 30 minutes, on Android's schedule, not the moment a token lands.
- WithdrawExcessLamports doesn't work on wrapped SOL accounts, so those are never trimmed.
- The honeypot and authority check runs on the first 30 priced tokens of a wallet, to keep a scan inside the free Coingecko key's budget. Tokens past that are graded on price, liquidity and volume alone.
- Accounts whose close authority belongs to another address (often a trading bot) can't be closed by you. Rent Back only trims those.
