#!/usr/bin/env bash
# The checks that prove this project works: tests, typecheck, and the end-to-end script
# that walks the demo path in a real browser against the real API, recording a screen
# video of it. Exits non-zero when anything fails.
#
# Keep it fast enough to run often (a few minutes at most), stop any server it starts
# before it exits, and never make a check pass by skipping, weakening or special-casing it.
set -euo pipefail
cd "$(dirname "$0")"

# Grading rules (pure, shared by the app and the evidence replay).
node --test app/src/core/ app/src/utils/

# Key proxy: unit tests plus a live call to the real Coingecko API with the key from the key store.
./keys.sh env proxy/.env.local COINGECKO_API_KEY >/dev/null 2>&1 || echo "check.sh: COINGECKO_API_KEY not in the key store yet; the live proxy test will fail"
(cd proxy && DEVNET_MINTER_KEY="$(cat ~/.config/long-tail/devnet-minter.json 2>/dev/null)" node --env-file-if-exists=.env.local --test lib/)

# App: typecheck, and the grading and transaction tests (live mainnet simulation) run above with app/src/core.
(cd app && npx tsc --noEmit)

# Demo path on the Android emulator (release APK installed): sample wallet graded with Coingecko data, widget registered.
# Records e2e/out/demo-path.mp4. Start the emulator first: emulator -avd seeker-demo
python3 -I e2e/demo_path.py

# Evidence labels: once evidence/EVAL_PLAN.md exists, the public text (README, submission text,
# video script) must label every evidence claim for its kind.
if [ -f evidence/EVAL_PLAN.md ] && [ -f evidence_lint.py ]; then
  python3 -I evidence_lint.py
fi

echo "check.sh: all checks passed"
