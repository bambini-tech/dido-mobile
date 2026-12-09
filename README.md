# DiDo Mobile

The DigitalDon terminal, rebuilt as a native Android app for the Solana
Seeker. Scan any token on any chain DigitalDon supports, read its score, zones
and holders, and trade it from your phone, paying from your Seed Vault in SOL.

Built for the Solana Mobile track of the Long Tail hackathon.

DiDo Mobile is DiDo, the whole of it, not a lighter version: the garden field
of every token the entry board read, the token page with its chart, its
wallet cluster map, zones, score and trade plan, the watchlist and its verdicts, and trading from the
phone's own wallet. It reads the same engine and the same data DiDo reads, and
it looks like DiDo.

## Install

Download the latest APK from
[Releases](https://github.com/bambini-tech/dido-mobile/releases/latest) on an
Android phone (arm64, Android 7 or later) and open it; allow installs from
your browser when asked. Built for the Solana Seeker; runs on any arm64
Android phone. Test builds are signed with a development key; the dApp Store
build will be release-signed.

## CoinGecko is the backbone

Every market read in the app is CoinGecko's on-chain data: pool resolution,
prices, candles at every timeframe, trending pools, search, token info, and
(with the Analyst plan) trades, top holders and top traders. The app makes
full use of the Analyst API through DiDo's own backend:

- **One key, its own plan, never on the phone.** DiDo's backend holds DiDo
  Mobile's Analyst key in its own variable, `CG_ANALYST_KEY`, separate from
  any other DigitalDon key, and relays `api/v3/onchain` to the app at
  `GET /v1/market/<path>`. This is where the app differs from the DiDo web
  app, which reads keyless from each visitor's browser.
- **The same JSON either way.** CoinGecko's on-chain API and GeckoTerminal
  answer the same shape, so the app's pipeline reads one format. When the
  relay is on (the backend says so in `/v1/features`), reads go there; when
  it is off, busy or past its day's share, the same read goes keyless from
  the phone, so the app never goes dark.
- **Built for many phones on one plan.** The relay serves only DiDo's native
  apps, only the on-chain paths the app uses, and one upstream read per URL
  for every phone asking at once; it paces itself under the plan's
  per-minute limit and spends at most a 31st of the month a day.

## What is new (built from 1 December 2026)

This app extends DigitalDon, an existing project. Everything in this
repository is new work, started on 5 December 2026. Built so far (see
`CHANGELOG.md` for each build):

- The native Android app: the home (trending, the garden field of the entry
  board's tokens drawn as glass with its ring of light and each token's logo,
  laid out as a map (up: room to the sell level; across: the last hour), a
  tap card with the token's last 24 hours and where its price sits between
  the buy zone and the sell level, and full screen to fly through, the
  watchlist and its verdicts, opened lately), search, the
  token screen (the live wallet cluster map as the ground of the screen,
  any holder's wallet scanned from it in a sheet over the page, and a sheet over it that rests on
  the price, market cap and Buy / Sell and drags up to five pages
  swiped sideways: the chart, which pans, zooms and stretches its prices
  like CoinGecko's and goes full screen, the top holders, the safety checks
  as questions, the pool, and the plan (DiDo's verdict, a price ladder, the score's
  reasons)), haptics, and DiDo's look drawn on the GPU.
- The portfolio: the Seeker's wallet, a connected EVM wallet or any EVM /
  Solana address, every chain's holdings, value and open PnL, as DiDo shows it.
- Wallets on any Android phone: Phantom and Solflare through their own
  encrypted app links, the Seeker's Seed Vault and any other wallet through
  Mobile Wallet Adapter, and EVM wallets (MetaMask, Trust Wallet, Rainbow,
  Coinbase Wallet, OKX Wallet or any other) through WalletConnect, paired
  by each wallet app's own link; both kinds connected at once.
- The trade sheet that drives DiDo's trade steps from the phone, with
  dido.surf's cross-chain trading: pay with anything the wallets hold on
  any network (or a token address pasted in) or let DiDo pick, get paid out
  on another network, gas for later, the trade's steps as it lands, the
  route in full and slippage of one's own.
- CoinGecko's on-chain API as the app's market data, including a relay on
  DiDo's backend that keeps the key off the phone (changes in the DigitalDon
  repository, dated and listed in `NEW_WORK.md`).

Still to come before the deadline (15 December), and not claimed until it is
in a build: the home-screen widget, alerts, camera scan, the Seeker Genesis
Token tier and SKR, and dApp Store packaging.

What already existed before 1 December and is reused, not claimed as new:

- DigitalDon's analysis engine (score, zones, trade plan), the same on every
  chain. The app extracts it from DigitalDon's source at build time.
- DiDo's trading backend: Jupiter swaps on Solana, Relay for cross-chain buys
  and sales, and the checks it runs on every transaction.
- DiDo's trade code (`dido/src/trade/`: the trade steps, the backend client,
  sign-in and the check that reads a transaction before the wallet signs).
  The app extracts it at build time and runs it unchanged; the host it runs
  in, the Mobile Wallet Adapter, app-link and WalletConnect wallets and the
  trade sheet are new.
- The holder map (the wallet cluster map) and DigitalDon's data API. The app
  extracts the map from DigitalDon's source at build time, into a page of its
  own drawn in a WebView; the native reads that feed it and the pane around it
  are new.

## Build

Requires Node 22, Java 21 and the Android SDK, plus a checkout of the
DigitalDon monorepo for the engine:

```bash
npm install
DIGITALDON_DIR=../DigitalDon npm run sync-engine
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

`engine.lock` pins the DigitalDon commit and engine version the app ships.

## Security and releases

- [`SECURITY.md`](SECURITY.md): how to report a vulnerability privately, and
  how the app keeps keys off the phone and checks every transaction before
  your wallet sees it.
- CI runs on every pull request with a read-only token and no secrets: a
  secret scan, a locked install without install scripts, a dependency audit,
  the typecheck and the tests.
- Releases are made by CI: a new version on `main` gets its `vX.Y.Z` tag and
  a GitHub release with that version's notes from [`CHANGELOG.md`](CHANGELOG.md).
- Contributors turn on the same secret scan before every commit with
  `git config core.hooksPath .githooks`.

## License

MIT
