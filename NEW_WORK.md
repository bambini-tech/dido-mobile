# New work for the Long Tail hackathon

The hackathon's rule: "Only new work. Build from 1 Dec onwards, and if you
extend an existing project, say in the README exactly what is new."

## In this repository

Every commit here is new work; the repository was created on 5 December 2026.
`git log` is the record.

## In the DigitalDon repository, for this app

Changes made in DigitalDon (DiDo's backend and docs) because of this app,
with their dates.

| Date | Component | Change |
|---|---|---|
| 2026-12-05 | dido-backend 0.38.0 | A declared native client (`NATIVE_CLIENTS`, the `X-DiDo-Client` header without an Origin): the app signs in to DiDo's backend as itself (`android://net.digitaldon.dido` in the signed message), and the web beta's page pass does not apply to it. |
| 2026-12-06 | dido-backend 0.39.0 | The market relay (`GET /v1/market/<path>`): CoinGecko's on-chain API on DiDo Mobile's own Analyst key (`CG_ANALYST_KEY`), native apps only, by allowed path and query, one read per URL for every phone, a per-minute lane, a daily share of the month and per-IP limits. |
| 2026-12-08 | webapp 2.13.0 | `focusWallet(address)` on the shared holder map's API: the camera on one wallet, framed with its group and links. The app's "show on map" beside each top holder calls it. |
| 2026-12-09 | webapp 2.13.1 | The shared holder map's pinch zoom follows the fingers 1:1. It used to compound on every move: a 10% finger spread zoomed to 170%. Found testing this app; every surface with the map gets it. |
| 2026-12-09 | dido-backend 0.43.0 | CoinGecko's wallet endpoints on the market relay (a wallet's balances and PnL across one VM's networks, its trades on one network), by shape only, so the app's wallet scans read CoinGecko first; `/v1/features` says `market.wallets`. |

## Existing, reused, not claimed

- DigitalDon's analysis engine and the holder map (extracted at build time).
- DiDo's data pipeline, mirrored in `src/data/pipeline.ts` (pair resolution,
  candles and their fallbacks).
- DiDo's trading backend and DigitalDon's data API.
