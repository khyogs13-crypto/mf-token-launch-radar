# PRETOKEN PULSE — peer-multiple launch radar for protocols whose token does not exist yet

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/khyogs13-crypto/mf-token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/khyogs13-crypto/mf-token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**PRETOKEN PULSE — peer-multiple launch radar pricing 198 pre-token protocols from 758 scanned across 33 categories and 116 chains, 40 watchlist covered, 6-step farm plan each**

A token launch radar built on the sealed DefiLlama snapshot. It filters out
wrapped, staked, bridged and exchange products of tokens that already trade,
then prices every genuinely pre-token protocol at the valuation its trading
peers carry:

```
implied value = TVL × category multiple × momentum × breadth × maturity
```

- **Category multiple** — median market-cap/TVL of the category's
  token-bearing peers, winsorised at 2× and shrunk toward the global median
  (0.214 from 128 peers) so thin peer sets whisper.
- **Momentum** — 7-day TVL change, clamped to a 0.85–1.15× factor.
- **Breadth** — chain count, up to 1.16×. **Maturity** — years tracked, 0.82–1.00×.
- **Conviction 0–100** — size 40, momentum 20, breadth 15, maturity 15,
  category heat 10, tiered S/A/B/C.

The board ranks 198 pre-token protocols (all 40 watchlist protocols at or
above the $50M floor included, plus 158 early ones below it) with $6.55B of
total implied launch value. Every detail view shows the full multiplication,
the conviction breakdown, signal tags, a risk note and a six-step farm plan
tuned to the protocol's category. Search, category/chain/tier filters, five
sort orders and deep links (`#detail=<slug>`, `#category=Dexs`,
`#watchlist=1`) all work offline from the entry's own files.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
# then open out/dashboard/index.html in a browser
```

Node 22.18+, standard library only, no network at run time. `main.ts` writes
`board.json` (198 ranked rows), `data.js`, copies `dashboard/` and
`screenshots/`, and writes `dossier.json` with the vendored make.fun library.
Two runs write identical bytes.

Implied value is a pricing exercise, not a promise that a token will launch.
Not financial advice.

---

<sub>Entered on [make.fun](https://make.fun/?ref=kn9de2q1&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
