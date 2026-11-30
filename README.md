# OFFTRACK

**Markets move. We keep the receipts.**

[![Live site](https://img.shields.io/badge/live-offtrack.markets-58d2fc?style=flat-square)](https://offtrack.markets)

| | |
|---|---|
| Chain | Elysium (chain ID 99901, gas token HYPE) |
| Contract address | `TBA` — not announced yet |
| Site | https://offtrack.markets |
| X | https://x.com/offtrack_markets |

## Overview

OFFTRACK is a round-by-round market engine on Elysium. Each round scans the tape, makes a call, settles the outcome and publishes the result to a public record. This repository holds the static site: a live market board, a pinned slot for the OFFTRACK token, and the network details needed to connect a wallet.

## Features

- Live Elysium market board: top pools by 24h volume, polled every 60 seconds, paused while the tab is hidden, with exponential backoff and last-good-data retention.
- Pinned row #1 for the OFFTRACK token. Until the contract address is announced it shows a branded placeholder; once stated it streams its own pair data and is removed from the trending rows.
- Contract-address slot at the top of every page, click to copy, inert until an address is stated.
- Single-source register for every external fact (stated / absent / unconfirmed). Absent records render inert with no link.
- Spring-physics scroll reveals, pointer and scroll parallax, spotlight hovers, count-up with flash on change. Everything falls back to instant under reduced-motion.

## Links

- Whitepaper: [docs/whitepaper.md](docs/whitepaper.md)
- Explorer: https://explorer.elysium.kinetiq.xyz
- RPC: https://rpc.elysium.kinetiq.xyz

## Build

```
npm install
npm run build     # writes dist/ and runs the gates
npm run serve     # serves dist/ on http://localhost:4181
```

Deploy output is `dist/`. To announce the contract address, set `CA_VALUE` in `src/js/register.js` and rebuild.

## License

MIT, see [LICENSE](LICENSE).
