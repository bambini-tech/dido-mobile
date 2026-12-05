# Changelog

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
