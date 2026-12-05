# Changelog

## [0.2.0] - 2026-12-05

### Added
- Trading on the phone. Buy and Sell on a token open a sheet made for the
  thumb: the amount and its presets, what pays (the chain's coin or its
  stable), what you get, at least, and the whole cost before you confirm.
- Solana wallets through Mobile Wallet Adapter: the Seeker's Seed Vault, or
  any wallet app on the phone that speaks it. Each signature is asked in the
  wallet app; the app never holds a key.
- DiDo's trade code, extracted from DigitalDon at build time and pinned in
  `engine.lock` like the engine: the trade steps, the backend client, sign-in,
  and the check that reads every transaction on the phone before the wallet
  is asked to sign it.
- A buy that lands puts the token on the watchlist.

## [0.1.0] - 2026-12-05

### Added
- The app: home (search, watchlist, trending on each chain from CoinGecko's
  on-chain data), search across every supported chain, and the token screen
  with DigitalDon's score, trade plan and pool numbers.
- A native candle chart drawn on the GPU: pinch to zoom, swipe with momentum,
  hold for a candle's prices, double-tap to reset; the engine's entry and exit
  zones on price; 5m, 15m, 1h, 4h and 1d.
- Watchlist kept on the phone, with live prices.
- DigitalDon's analysis engine, extracted from the DigitalDon source at build
  time and pinned in `engine.lock` (engine 1.32.0).
