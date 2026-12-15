# Rent Back

Rent Back is an Android app for Solana phones. It grades every token in your wallet with Coingecko data and gets back the SOL locked in the accounts you no longer need.

Every token account on Solana holds a SOL deposit (Solana calls it rent). Wallets that have traded memecoins or caught airdrops hold dozens of these accounts: a few live tokens, plus dead ones, spam and empty accounts. Rent Back reads them all and sorts each token:

- **Close**: empty, spam (Coingecko flags it as a honeypot), dead (under $100 of liquidity left) or listed on no DEX at all. The token is burned, the account closed, the whole deposit comes back.
- **Sell first**: still worth a dollar or more. Rent Back gets a Jupiter quote for each one and sets it against the Coingecko price. A swap that pays more than 15% under that price is left out unless you tick it. You approve the sells once, and the emptied accounts move to Close. Rent Back never burns a token worth a dollar or more.
- **Keep**: alive. The token stays, and the part of its deposit above today's lower rent minimum comes back (Solana cut rent in September 2026; the Token Program's new WithdrawExcessLamports instruction returns the difference without closing the account).

One approval in your wallet sends the whole cleanup.

**APK:** [latest release](https://github.com/kinnuworks/rent-back/releases/latest). **Try it in 30 seconds:** install the APK, open it, and the first screen shows a real public wallet already graded. Tap **Practice on devnet**, connect any devnet wallet (Solana Mobile's Fake Wallet works), tap **Send me practice tokens**, then **Get … SOL back** and approve.

<p>
<img src="docs/img/sample-graded.png" width="260" alt="A public trader wallet graded: SOL back, then Close, Sell first and Keep">
<img src="docs/img/practice-graded.png" width="260" alt="Practice mode on devnet: four practice tokens graded from Coingecko data">
<img src="docs/img/widget.png" width="260" alt="The home-screen widget showing the SOL waiting in a wallet">
<img src="docs/img/alert.png" width="260" alt="The spam alert after a junk airdrop in practice mode">
</p>

## Check it yourself

- A real cleanup, signed in the Fake Wallet through Mobile Wallet Adapter from practice mode on devnet: [closeAccount, burnChecked, closeAccount, finalized](https://explorer.solana.com/tx/5Es2q82r5n7hPwqtWSRJy8PqcUGc5TQ6YoXBK5Za3aAA4omtNSWVYC72xJtxqvtCJ986WLohrVHnd33QGeVqV9ZD?cluster=devnet). The wallet's SOL went up by 0.00150395 after the 5,000-lamport fee.
- Coingecko data as the app gets it, through our proxy: [BONK on /api/market](https://rent-back-proxy.vercel.app/api/market?mints=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263).
- Every check: `./check.sh` (grading rules, mainnet simulations of the cleanup transactions, the proxy against the live Coingecko API, the devnet practice flow, a Seeker Genesis Token holder on mainnet).

## How Coingecko API is used

All market data comes from Coingecko's onchain API, called through a small proxy so no key ships in the app ([proxy/lib/cg.ts](proxy/lib/cg.ts)):

- `GET /onchain/networks/solana/tokens/multi/{addresses}`: price, total pool liquidity and 24-hour volume for up to 30 tokens per call. This decides Close, Sell first or Keep ([app/src/core/grade.ts](app/src/core/grade.ts)).
- `GET /onchain/networks/solana/tokens/{address}/info`: the honeypot flag, mint and freeze authority, holder count and GeckoTerminal score. A honeypot is graded as spam whatever price it shows.
- Every screen and the widget that show this data say "data from CoinGecko".

## How Solana Mobile is used

- Built from the official `expo-kit-uniwind` template (`npx solana-mobile@latest create`), native Android, no web view.
- Mobile Wallet Adapter connects the wallet and signs the cleanup: every batch goes to the wallet in one `signAndSendTransactions` request ([app/src/app/index.tsx](app/src/app/index.tsx)).
- The transactions burn and close accounts and call WithdrawExcessLamports on the Token and Token-2022 programs, packed under Solana's 1,232-byte limit and checked by simulation ([app/src/core/plan.ts](app/src/core/plan.ts)).
- A home-screen widget shows how much SOL is waiting and refreshes every 30 minutes ([app/src/widget](app/src/widget)).
- When that refresh finds new spam or unlisted tokens in your own wallet, it posts a lock-screen alert naming them ([app/src/core/alert.ts](app/src/core/alert.ts)). In practice mode, **Airdrop me a junk token** drops a token no exchange lists into your devnet wallet and runs the same refresh, so you can see the alert yourself.
- A wallet that holds a Seeker Genesis Token gets a Seeker badge, and the token is never closed or burned. It is recognised the way Solana Mobile's own package does it: a Token-2022 mint whose group member and metadata pointer both name the SGT group ([app/src/core/scan.ts](app/src/core/scan.ts)).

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
- Accounts whose close authority belongs to another address (often a trading bot) can't be closed by you. Rent Back only trims those.
