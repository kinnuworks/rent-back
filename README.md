# Rent Back

Rent Back is an Android app for Solana phones. It grades every token in your wallet with Coingecko data and gets back the SOL locked in the accounts you no longer need.

Every token account on Solana holds a SOL deposit (Solana calls it rent). Wallets that have traded memecoins or caught airdrops hold dozens of these accounts: a few live tokens, plus dead ones, spam and empty accounts. Rent Back reads them all and sorts each token:

- **Close**: empty, spam (Coingecko flags it as a honeypot), dead (under $100 of liquidity left) or listed on no DEX at all. The token is burned, the account closed, the whole deposit comes back.
- **Sell first**: still worth something. Sell it in your wallet, then close it here. Rent Back never burns a token worth a dollar or more.
- **Keep**: alive. The token stays, and the part of its deposit above today's lower rent minimum comes back (Solana cut rent in September 2026; the Token Program's new WithdrawExcessLamports instruction returns the difference without closing the account).

One approval in your wallet sends the whole cleanup.

**APK:** see the latest GitHub release. **Try it in 30 seconds:** install the APK, open it, and the first screen shows a real public wallet already graded. Tap **Practice on devnet**, connect any devnet wallet (Solana Mobile's Fake Wallet works), tap **Send me practice tokens**, then **Get … SOL back** and approve.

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

Being written as the build goes on.
