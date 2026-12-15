# Evaluation plan

This plan is written and committed before any evaluation run. The commit hash and time of this file show that the question, the data, the baseline and the success rule were fixed before any result existed. If something has to change after a run, the change goes under "Changes after the first run" with its reason, and the original lines stay as they were.

There are no real users in this evaluation. Nobody was recruited, messaged or contacted for it, and our own traffic counts as testing, never as usage.

## Question
In active Solana trader wallets, how much SOL sits in token accounts the app would close, and what share of the tokens they still hold does Coingecko onchain data mark as dead (Expired or Unlisted) or spam?

## Metric and threshold
- Metric: (1) per wallet, SOL returned by the app's default plan: the full deposit of every account it closes by default (empty accounts plus accounts of tokens labelled Expired or Spam; Unlisted tokens with a balance are opt-in since 15 Dec, after the security review, and are reported apart as "more if you tick unlisted tokens", not in the headline) plus the excess above the current rent-exempt minimum of every account it keeps (P-token WithdrawExcessLamports): median over wallets, with the closing part and the keep-and-trim part also reported apart; (2) share of non-empty held tokens labelled Expired, Unlisted or Spam, pooled over wallets. Labels by the app's own rule (Coingecko onchain token info and top pools: no listed pool = Unlisted; total pool liquidity under $100 = Expired; honeypot or no 24h volume = Stale or Spam), computed by the same code the app's backend runs.
- Threshold: (1) median reclaimable SOL at least 0.01 SOL per wallet; (2) reported against the baseline below, no threshold (it is a description of the field, not a win).
- Interval: 95%, from `python3 evidence/interval.py` (Wilson for k of n, bootstrap for a mean or a difference)

## Data
- Dataset: Solana mainnet token accounts (public RPC getTokenAccountsByOwner) and Coingecko onchain API token info and top pools, for wallets taken from the trade lists (tx_from_address) of the 20 trending Solana pools on Coingecko's onchain trending endpoint at the time of the run.
- Version or hash: a snapshot taken at run time, saved as evidence/data/wallets-<date>.json with its SHA-256; the rerun reuses the saved snapshot by default and can take a fresh one with --fresh.
- Split: building slice = the 8 wallets scanned in the prototype on 15 Dec 2026 (one pool, never reported); test slice = 200 wallets, 10 per pool from the 20 trending pools, deduplicated, seed 20261215, excluding the building slice.

## Baseline
- Whose: CoinGecko Research, How many cryptocurrencies have failed (Jan 2026): 53.2% of all tokens tracked on GeckoTerminal have failed (https://www.coingecko.com/research/publications/how-many-cryptocurrencies-failed). For reclaimable SOL the baseline is the wallet's own state: 0 SOL returned without a cleanup.

## Success rule
Claim (1) holds if the low end of the 95% bootstrap interval of the median reclaimable SOL is at least 0.01 SOL. Claim (2) is reported as measured with its Wilson interval next to the 53.2% base rate, whichever side it falls.

## Models and seeds
- Models: none
- Seeds: 20261215 (wallet sampling and bootstrap)

## How results are reported
Every result names its kind at first mention, gives n, the source, the period and a 95% interval, and links its rerun command and commit. Measured numbers and estimates are kept apart, and failures are shown next to successes.

| Kind | Label at first mention | Travels with the number | Never used for this kind |
|---|---|---|---|
| Replay on public data | Back-test on public data (<dataset>, <years>) | n records, source and licence, period, whose baseline, 95% interval, rerun command and commit | `users`, `patients helped`, `customers`, `pilot`, `deployed with`, `proven`, `clinically validated` |
| Estimate from a replay | Estimate, not an observed result | the assumptions, and the data fields used to price it | `impact achieved`, `saved X hours for users`, `lives saved` |
| Real public system | Test transactions from wallets we control (addresses listed), or replayed in our own forks | counts, links, addresses | `users`, `volume`, `traction` |
| Break test | Our own break test (we tried to make it fail) | what we tried, how many attempts, what broke and what we fixed | `users`, `testers`, `validated` |

The README and the submission text open their evidence section with one line before any number:

> Evidence, stated plainly: no real users yet; it was built for this hackathon. Instead: <a back-test on <dataset> against <published baseline>>, <test transactions from wallets we control>, <our own break test of <the main claim>>. Each one reruns from the repo with one command.

Then one card per claim:

> Claim: <product> <does k of n <cases>> at <budget>.
> Evidence type: <label from the table above>, not real users.
> Data: <dataset, link, licence>, <period>, <n rows>. Baseline: <source> scores <x> on the same split.
> Result: <y> (95% interval <a> to <b>).
> Rerun: `<command>` at commit <hash>. Limits: <historical data, no live behaviour; any specific skew>.

Then a short limits paragraph, in numbers: zero real users, the interval, the data's years, and the next real test, with the metric and threshold that would change the conclusion.

## Changes after the first run

15 Dec 2026 16:46 IST (commit eabb651; first written as 16:55 by mistake), after three failed test-slice runs and before any full result:
- What happened: run 1 (13:31 IST) stopped on a Coingecko rate-limit answer. Run 2 (about 13:38 IST) finished with 195 of 200 wallet scans refused by the public RPC; it printed numbers for the 5 wallets that did scan, which are not used anywhere. Run 3 (13:41 to 16:15 IST) scanned all 200 wallets but stopped while pricing their tokens: many sampled trade signers are bots holding thousands of tokens, and pricing them used about 3,000 of the Demo key's 10,000 monthly credits (6,510 left on 15 Dec). No result came out of run 3.
- Change: the test slice becomes 60 wallets, 3 per pool from the same 20 trending pools, same seed, still excluding the building slice. A sampled wallet that holds more than 150 tokens with a balance is skipped as a bot and the next one in the seeded order is taken; the number skipped is reported. Each wallet is graded exactly as the app grades it: market data for every held token, and the honeypot and authority check for at most 30 priced tokens per wallet (the app's own limit, which keeps a judge's scan cheap). The run stops if it would pass 1,200 Coingecko calls, so the live app keeps enough credits through judging.
- Why: the Demo key's monthly credits are shared with the live app, which has to keep working until results on 22 Dec. Metric, baseline and success rule are unchanged. The skip rule means the result describes wallets of people, not of trading bots; the limits paragraph says so.
None yet. 15 Dec 2026 05:15 IST, before any test-slice run: metric (1) now also counts the excess rent of kept accounts, after a mainnet simulation showed WithdrawExcessLamports is live (the building slice only, nothing reported).
