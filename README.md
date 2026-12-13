<p align="center">
  <img src="docs/icon.png" width="88" alt="DiDo">
</p>

<h1 align="center">DiDo Mobile</h1>

<p align="center">
  <b>Discover. Analyze. Trade.</b><br>
  Simple and easy, in one surface, across every chain.
</p>

<p align="center">
  <a href="https://github.com/bambini-tech/dido-mobile/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/bambini-tech/dido-mobile?label=release&color=111111"></a>
  <img alt="Android" src="https://img.shields.io/badge/Android-arm64-111111">
  <img alt="Solana Seeker" src="https://img.shields.io/badge/built%20for-Solana%20Seeker-111111">
  <img alt="CoinGecko API" src="https://img.shields.io/badge/data-CoinGecko%20API-111111">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-111111">
</p>

<p align="center">
  <img src="docs/screenshots/home.jpg" width="250" alt="Home: trending, the field and Discover">
  &nbsp;
  <img src="docs/screenshots/token.jpg" width="250" alt="A token: its holder map, price, Buy and Sell">
  &nbsp;
  <img src="docs/screenshots/wallet.jpg" width="250" alt="A holder's profit and trades, from CoinGecko">
</p>

DiDo Mobile is the DigitalDon terminal as a native Android app for the
Solana Seeker. It finds the tokens worth a look, shows who holds them and
what the chart says, and lets you buy or sell from your phone's own wallet,
**moving between Solana and the EVM chains as if they were one**.

Built for the **Solana Mobile (Seeker) track of the Long Tail hackathon**
(Superteam × CoinGecko), with **CoinGecko's API as its data backbone**.

**[Download the APK](https://github.com/bambini-tech/dido-mobile/releases/latest/download/dido.apk)** ·
[For judges](#for-judges) ·
[How CoinGecko powers it](#coingecko-is-the-star) ·
[Every chain as one](#every-chain-one-experience) ·
[What is new](#what-is-new)

---

## Every chain, one experience

Most people hold on Solana and miss what moves on Ethereum, Base or
Arbitrum, or the other way round. DiDo Mobile takes the wall between them
away:

- **Buy EVM tokens with Solana assets.** Your Solana wallet pays in SOL or
  USDC for a token on Ethereum, Base and the other EVM chains, and the token
  arrives in your EVM wallet. One trade, signed once.
- **And the other way round.** Your EVM wallet pays from its networks for a
  Solana token, and the token arrives in your Solana wallet.
- **Sell into the chain you want.** Sell a token and get paid out on another
  network, in the coin you choose.
- **Two wallets, one portfolio.** Connect a Solana wallet (on a Seeker, one
  tap with **Connect with Seeker**; Phantom, Solflare or any Mobile Wallet
  Adapter wallet on any phone) and an EVM
  wallet (MetaMask, Trust Wallet, Rainbow, Coinbase Wallet, OKX Wallet or any
  WalletConnect wallet) at the same time. Both join one portfolio, and either
  can pay for a trade on any supported chain.
- **No dead ends.** Pay with anything your wallets hold, or let DiDo pick;
  the trade sheet shows the whole route before you sign, adds gas for later
  when you have none on the token's chain, and shows each step as it lands.

Chains in the app: **Solana, Ethereum, Base, Arbitrum, Robinhood Chain,
Mantle and Arc**, plus Quai and Elysium for scans. Trades run through DiDo's
backend (Jupiter on Solana, Relay across chains), and every transaction is
checked before your wallet sees it.

## Discover

<p>
  <img src="docs/screenshots/discover.jpg" width="250" alt="Discover: CoinGecko's lists across every chain">
  &nbsp;
  <img src="docs/screenshots/fieldcard.jpg" width="250" alt="The field: a pick's last 24 hours and where its price sits">
</p>

- **Discover**, under CoinGecko's own logo: trending pools, the day's
  gainers, new pools and the most searched, across every chain the app
  offers, each with its price, 24 h change, volume and liquidity. Gainers and
  New list only pools that pass CoinGecko's honeypot and trust-score checks.
- **Trending** across the top: DigitalDon's hot list and what its groups call
  most, every move in mint (up) or coral (down).
- **The field**: every token DigitalDon's entry board read, laid out as a
  map. Up means room to the sell level, across means the last hour. The picks
  glow; tap one for its last 24 hours (CoinGecko's candles), where its price
  sits between the buy zone and the sell level, and one tap to scan it.
- **Watching** and **opened lately** keep your tokens one tap away.

## Analyze

<p>
  <img src="docs/screenshots/token.jpg" width="250" alt="The holder map as the ground of the token page">
  &nbsp;
  <img src="docs/screenshots/dossier.jpg" width="250" alt="One holder: what it holds, its roles and links">
  &nbsp;
  <img src="docs/screenshots/chart.jpg" width="250" alt="The chart: candles and prices by CoinGecko">
</p>
<p>
  <img src="docs/screenshots/safety.jpg" width="250" alt="Safety checks as plain questions">
  &nbsp;
  <img src="docs/screenshots/plan.jpg" width="250" alt="DiDo's verdict, score and price ladder">
  &nbsp;
  <img src="docs/screenshots/walletsheet.jpg" width="250" alt="A holder's whole wallet, opened from the map">
</p>

- **Who holds it.** The token's live holder map is the ground of the page:
  wallets that move together drawn as groups; insiders, snipers and fresh
  wallets marked. Tap any holder for what it holds and how it links to the
  rest, then open its wallet in one tap.
- **Any holder's wallet.** What it holds on every chain, what it paid, what
  it already took out, and its latest trades in this token, from CoinGecko's
  wallet API.
- **The chart** at five timeframes, from CoinGecko's candles: pan and pinch
  on both axes, a crosshair, full screen, DiDo's buy zone drawn on it.
- **Safety as plain questions.** Can you sell it? Can more be minted? Can
  your tokens be frozen? Does it take a tax? How does CoinGecko rate it?
  "No data" means the check could not be read, never that it is safe.
- **The plan.** DiDo's verdict and score out of 100, the buy zone and the
  sell level on a price ladder, and the reasons behind the score.

## Trade

<p>
  <img src="docs/screenshots/trade.jpg" width="250" alt="The trade sheet: pick a wallet app, approve there, come back">
  &nbsp;
  <img src="docs/screenshots/portfolio.jpg" width="250" alt="Portfolio: a Solana and an EVM wallet, or any address">
</p>

- **Buy and Sell sit under the price** on every token page. The trade sheet
  opens over the page: pick your wallet app, approve there, come straight
  back. On a Seeker, **Connect with Seeker** (Solana Mobile's Seeker
  Connect) goes straight to the phone's own wallet; after the first
  approval, one tap reconnects with no prompt. Every other phone gets its
  best route: Phantom and Solflare by their app links, any other wallet over
  Mobile Wallet Adapter, EVM wallets over WalletConnect.
- **Pay with anything, on any chain** (see above). Amounts in dollars or in
  the coin, 25 / 50 / 100% of a holding, slippage automatic or your own.
- **Portfolio**: your connected wallets, or any EVM or Solana address you
  follow (read-only). Every chain's holdings, value, 24 h change, open and
  taken profit and loss, each token one tap from its scan.
- **Your position** on every token you hold, over Buy and Sell: its worth
  and PnL at a glance; tap for DiDo's records (average entry, unrealised,
  realised and total PnL, fees, every fill), an entry of your own for tokens
  bought elsewhere, and Sell 25% / 50% / all.
- **Trade history**: every buy and sell your wallets made in DiDo, with what
  paid, where, the fee, the route and each transaction, exported as CSV or
  JSON for your own books through Android's share sheet.

## CoinGecko is the star

<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/partners/coingecko-api.png">
    <img alt="CoinGecko API" src="assets/partners/coingecko-api-light.png" height="40">
  </picture>
</p>

DiDo Mobile reads several APIs, each for what it does best. CoinGecko's
on-chain API is the one it stands on: the candles behind every chart and
every score, the whole Discover section, token logos and safety answers,
and every wallet scan with its profit and loss.

### Endpoint by endpoint

| CoinGecko on-chain endpoint | Where it shows in the app | Plan |
| --- | --- | --- |
| `networks/{net}/pools/{pool}/ohlcv/{minute,hour,day}` | The chart at every timeframe, the field card's 24 h line, and the candles DigitalDon's engine reads for the score, the zones and the plan | any |
| `networks/trending_pools?duration=6h` | Discover · Trending, across every chain | any |
| `pools/megafilter` with `checks=no_honeypot,good_gt_score` | Discover · Gainers and Discover · New, filtered for safety | Analyst |
| `pools/trending_search`, priced by `networks/{net}/pools/multi/{pools}` | Discover · Searched, priced in batches of 30 pools a request | Analyst |
| `networks/{net}/tokens/{token}/info` | Token logos; the honeypot check, Solana mint and freeze authority, the trust score (`gt_score`) and the verified badge in Safety | any |
| `wallets/{address}/balances` | Portfolio and any holder's wallet: holdings, value and 24 h change on every EVM chain and Solana | Analyst |
| `wallets/{address}/pnl` | Open and taken profit and loss, average buy price, buy and sell counts and volumes | Analyst |
| `networks/{net}/wallets/{address}/trades?token=` | A holder's latest trades in the token on screen | Analyst |
| `networks/{net}/tokens/{token}/pools`, `networks/{net}/pools/{pool}`, `search/pools` | Pools and search on chains the other indexes miss (Quai), and other pools of a token when its main pool has no candles | any |

### How the app uses the Analyst plan

```mermaid
flowchart LR
  P["DiDo Mobile<br/>(every phone)"] -- "GET /v1/market/&lt;path&gt;<br/>native app only" --> R["DiDo backend<br/>market relay"]
  R -- "Analyst key<br/>(never on the phone)" --> CG["CoinGecko<br/>on-chain API"]
  P -. "keyless fallback,<br/>same JSON" .-> GT["GeckoTerminal<br/>public API"]
```

- **One key, its own plan, never on the phone.** DiDo's backend holds the
  app's Analyst key in its own variable, apart from every other DigitalDon
  key, and relays `api/v3/onchain` to the app at `GET /v1/market/<path>`.
  The APK carries no key. The relay answers DiDo's native apps only, and
  only the on-chain paths the app uses. This is where the app differs from
  DiDo on the web, which reads keyless from each visitor's browser.
- **Built for many phones on one plan.** One upstream read per URL serves
  every phone asking at once; the relay paces itself under the plan's
  per-minute limit and spends at most a 31st of the month in a day.
- **Never dark.** CoinGecko's on-chain API and GeckoTerminal answer the same
  JSON, so the app's pipeline reads one format. When the relay is busy, off
  or past its day's share, market reads go keyless from the phone. Wallet
  scans and the Analyst-only Discover lists need the plan; without it the
  app shows DigitalDon's own wallet scan and the Trending list.
- **More, never less.** CoinGecko's wallet read draws a portfolio in seconds
  with what DigitalDon's own scan does not have (24 h change, profit already
  taken, average buy price, a wallet's trades in the token). DigitalDon's
  scan runs beside it and adds what CoinGecko does not cover (Mantle, Quai,
  Elysium, spam flags, dust, NFTs). Either one alone still draws the wallet.
- **CoinGecko fills, DigitalDon decides.** A safety question DigitalDon's own
  checks answer keeps DigitalDon's answer; CoinGecko's fills the ones left
  open, and the screen says which came from CoinGecko.
- **Credited where it shows.** Every screen with CoinGecko's data carries
  CoinGecko's mark, one tap from its API page: the chart, the pool, the
  safety checks, the portfolio, a wallet and Discover.

### The other sources, and why

| What | Source | Why |
| --- | --- | --- |
| Holder map and wallet clusters, the entry board, the Trending strip, spam flags; wallets on Mantle, Quai and Elysium | DigitalDon's data API | DigitalDon's own analysis |
| Score, zones and trade plan | DigitalDon's analysis engine, **on CoinGecko's candles** | DigitalDon's own analysis |
| Typed search, resolving an address to its deepest pool, live quotes on the home | DexScreener, then CoinGecko | The same order as DiDo on the web, so both open the same pool for the same token |
| Candles for a Solana token too young for pool history | Jupiter | Only when CoinGecko has no candles yet |
| Swaps and cross-chain trades | DiDo's backend (Jupiter, Relay) | Execution, not data |

## For judges

**Install.** On an arm64 Android phone (Android 7 or later; built for the
Seeker), download
**[dido.apk](https://github.com/bambini-tech/dido-mobile/releases/latest/download/dido.apk)**
(the [latest release](https://github.com/bambini-tech/dido-mobile/releases/latest)'s
APK, its SHA-256 beside it) and open it, allowing installs from your browser
when asked. Builds from before the release key were signed with a
development key: if one is on the phone, uninstall it first.

**A five-minute tour:**

1. **Home.** Swipe the Trending strip, tap a glowing pick on the field, and
   scroll to Discover to switch between Trending, Gainers, New and Searched.
2. **Open a token.** Its holder map fills the screen. Tap a bubble, then
   **Open wallet** for that holder's portfolio and profit (CoinGecko).
3. **Tap the sheet's handle or drag it up.** Chart, Holders, Safety, Pool and
   Plan, swiped sideways.
4. **Connect and sign.** Tap **Buy**, pick your wallet (**Connect with
   Seeker** on a Seeker; Phantom, Solflare or any Mobile Wallet Adapter
   wallet on any phone),
   approve the sign-in there and come back. Enter an amount, check the route
   and sign. For a cross-chain buy, connect an EVM wallet too, open an
   Ethereum or Base token and pay from your Solana wallet.
5. **Portfolio.** From the home, connect a Solana and an EVM wallet, or follow
   any address, and see every chain in one view.

**How the work maps to the track:**

| The track asks for | In DiDo Mobile |
| --- | --- |
| A native app made for the phone | Native Android (React Native, drawn on the GPU with Skia): one-thumb sheets, haptics, gestures on the chart, map and field, signing in the phone's own wallet apps |
| CoinGecko data at its core | Candles, Discover, token info, safety answers and every wallet scan (table above), on an Analyst key that never leaves the backend |
| Meaningful Solana use through Mobile Wallet Adapter | Seeker Connect (over MWA) on a Seeker, any MWA wallet elsewhere: they sign the sign-in and every Solana trade; SOL and USDC pay for tokens on the EVM chains |
| Judges install the APK and run connect and sign | The tour above |
| dApp Store readiness, SKR, Seeker Genesis Token (bonus) | Planned before the deadline, listed under [Still to come](#still-to-come), not claimed until built |

## What is new

The hackathon accepts new work from 1 December 2026, and an existing project
may be extended if its README says exactly what is new.

**New, in this repository (started 5 December 2026):** the whole Android app.
The home (Trending, the field, Discover, Watching, Opened lately), search,
the token page (the holder map as its ground; the sheet with chart, holders,
safety, pool and plan), any holder's wallet from the map, the portfolio
across both wallets, the trade sheet with cross-chain trading, your
position and the trade history with its export, the wallet
connections (Seeker Connect on a Seeker, Mobile Wallet Adapter, Phantom and Solflare app
links, WalletConnect for EVM wallets), CoinGecko as the app's data, haptics
and DiDo's look drawn on the GPU. [`CHANGELOG.md`](CHANGELOG.md) has every
build.

**New for this app, in the DigitalDon repository:** DiDo backend's
native-client sign-in, the CoinGecko market relay and its wallet routes,
and two holder-map fixes found while building the app. Each is dated in
[`NEW_WORK.md`](NEW_WORK.md).

**Existing before 1 December, reused and not claimed:**

- DigitalDon's analysis engine (score, zones, trade plan). The app extracts
  it from DigitalDon's source at build time, pinned in `engine.lock`.
- DiDo's trading backend: Jupiter swaps on Solana, Relay for cross-chain
  trades, and the checks it runs on every transaction.
- DiDo's trade code (`dido/src/trade/`: the trade steps, the backend client,
  sign-in and the transaction check). The app extracts it at build time and
  runs it unchanged (its position and trade history modules included); the
  host it runs in, the wallet connections, the trade sheet, the position card
  and the history screen are new.
- The holder map and DigitalDon's data API. The app extracts the map at build
  time into a page of its own; the native reads that feed it and the pane
  around it are new.
- DiDo's data pipeline, mirrored in `src/data/pipeline.ts`.

### Still to come

Planned before the deadline (15 December 2026), and not claimed until it is
in a build: the home-screen widget, alerts, camera scan, the Seeker Genesis
Token tier and SKR, and dApp Store packaging (the release-signed APK comes
from CI once the release key is set up, [`RELEASING.md`](RELEASING.md)).

## Architecture

```
src/app/     screens (expo-router): home, search, token, wallet, portfolio, history, field
src/ui/      the look: glass, water, the field and the chart (Skia), sheets, the trade sheet
src/data/    reads: CoinGecko (candles, Discover, wallets, token info), DigitalDon's API, the mirrored pipeline
src/state/   on the phone: the portfolio book, watchlist, opened lately, trusted tokens
src/trade/   the host DiDo's trade code runs in: wallets (MWA, app links, WalletConnect) and signing
tools/       sync-engine: extracts the engine, the holder map and the trade code from DigitalDon
```

React Native with Expo; Skia for the field and the chart; Reanimated and
Gesture Handler for motion; a WebView for the extracted holder map; Mobile
Wallet Adapter and WalletConnect for wallets.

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
CI builds every release the same way and signs it
([`RELEASING.md`](RELEASING.md)). Checks:

```bash
npm run typecheck && npm test
```

## Security and releases

- **No keys in the app.** The repository is public and an APK can be
  unpacked, so neither holds anything secret: keyed reads and trading go
  through DiDo's backend.
- **Every transaction is read before you sign.** DiDo's trade code checks
  what a transaction does before your wallet sees it, and the app checks
  what the wallet hands back before anything is sent. [`SECURITY.md`](SECURITY.md)
  has the details and how to report a vulnerability privately.
- **Few permissions.** The network and vibration only: no storage, no
  overlay, no location, contacts or camera.
- **CI** runs on every pull request with a read-only token and no secrets: a
  secret scan, a locked install without install scripts, a dependency audit,
  the typecheck and the tests.
- **Releases** are made by CI: a new version on `main` gets its `vX.Y.Z` tag,
  a GitHub release with that version's notes from
  [`CHANGELOG.md`](CHANGELOG.md), and its APK as `dido.apk`, built from the
  tag and signed with the release key, with its SHA-256 beside it. Each
  secret sits in a job of its own that runs no dependency: the build itself
  holds none ([`RELEASING.md`](RELEASING.md)).
- Contributors turn on the same secret scan before every commit with
  `git config core.hooksPath .githooks`.

## License

MIT
