# DiDo Mobile — plan

The DigitalDon terminal as a native Android app for the Solana Seeker, built
for the Solana Mobile track of the Long Tail hackathon (build window
1–15 December 2026, results 22 December).

## Short answer

A React Native (Expo) app. The token scan, chart, holder map, wallet and
trading are made for one hand and a thumb, and the phone-only features carry
the story: point the camera at an address, pay from the Seed Vault in SOL for
a token on any chain, keep the watchlist on the home screen, get an alert when
a token enters its buy zone.

It is **multi-chain**, like DigitalDon: Solana, Ethereum, Base, Arbitrum,
Mantle, Robinhood Chain and Arc. Solana is home: the default chain, the
payment rail (SOL and USDC pay for tokens on every chain), and the wallet the
phone signs with (Mobile Wallet Adapter, Seed Vault). BNB Chain is off for now (2026-12-09):
DigitalDon's sources do not cover its holders well enough for the holder map.

## What it reuses, and how

| Piece | Source | How it gets here |
|---|---|---|
| Analysis engine (score, zones, trade plan) | `webapp/index.html` ENGINE block in the DigitalDon monorepo | Extracted at build time with `shared/engine/extract.mjs`, pinned in `engine.lock`. Never copied by hand. |
| Holder map | `webapp/index.html` HOLDERMAP block | Same, via `shared/holdermap/extract.mjs`, shown in one embedded web view. |
| Pair resolution and candles | DiDo's pipeline (`dido/src/dido.js`) | Mirrored in `src/data/`, with the DiDo version it mirrors in the file header. GeckoTerminal pair parsing comes from its marked block. |
| Trading (Jupiter, Relay, checks) | `dido-backend` | Its HTTP API, unchanged where possible. |
| The trade state machine, the transaction check, the position and the trade history | `dido/src/trade/flow.js`, `verify.js`, `api.js`, `position.js`, `history.js` (DOM-free, tested in DiDo) | Extracted at build time like the engine and hashed in `engine.lock`. The phone checks a transaction's bytes with the same code as DiDo's page before the wallet is asked to sign; never a hand port. |
| Holder intel, wallet scan | DigitalDon bot API | Its public HTTP API, like any client. Wallet scans read CoinGecko's wallet API first (0.17.0); the bot's scan runs beside it for the chains CoinGecko does not cover (Mantle, Quai, Elysium), the spam flags, dust and NFTs. |

A token scores the same in the app as on the web, the bot and DiDo, because it
is the same engine on the same candles.

## CoinGecko at the core

CoinGecko's on-chain API (GeckoTerminal's data, keyed) is the market data the
engine reads: the 1h and 4h candles behind every score and zone, token info,
the trending feed on home, the watchlist and widget prices (one batched read
per chain), and the alert checks. The key (hackathon Analyst plan) stays on
DiDo's backend, which relays the reads; with the relay unset the app reads
GeckoTerminal keyless from the phone's own IP, same JSON.

Since 0.17.0 (owner, 2026-12-09: "CoinGecko is our star", "enhanced rather
than scaled down") the app also reads, on the Analyst plan:

- **Wallet scans**: a wallet's balances (value, price, 24 h change) and PnL
  (open and taken, average buy, buys and sells) across every EVM network the
  app offers and Solana, and a wallet's trades in one token. The portfolio
  merges them with the bot's scan, which keeps running; the holder map's
  wallet sheet shows the wallet's PnL and trades in the token on screen.
- **Discover** on the home: trending pools across networks, the day's
  gainers, new pools and most searched (megafilter and trending search),
  filtered to the app's chains, beside the bot's board.
- CoinGecko's mark on every screen with its data (`src/ui/partners.tsx`).

## Phone-only features

- **Camera scan**: an address or QR code on a poster, a screen, a friend's
  phone opens the scan.
- **Home-screen widget**: the watchlist with live price, change and score.
- **Alerts**: entered the buy zone, liquidity pulled, a big sell; checked in
  the background, delivered as notifications.
- **Gestures and haptics**: pinch and pan the chart, swipe between panes,
  long-press for detail, a tick when a trade lands.
- **NFC (stretch)**: tap phones to hand over a token or a Solana Pay request.
- **Seeker**: Seed Vault signing through Mobile Wallet Adapter, a Seeker
  Genesis Token tier, SKR.

## Wallets

DiDo's wallet layer (`trade/wallet.js`) finds Solana wallets through the
Wallet Standard (`standard:connect`, `standard:disconnect`, `standard:events`,
`solana:signTransaction`, `solana:signMessage`) and EVM wallets through
EIP-6963. The app registers **Mobile Wallet Adapter as a Wallet Standard
wallet** (each feature one `transact()` session with the wallet app) and
WalletConnect's provider as an EIP-6963 wallet, so the extracted trade code
runs unchanged.

- **Solana**: on a Seeker, Seeker Connect (`src/trade/seeker.ts`, Solana
  Mobile's SDK over MWA): "Connect with Seeker" goes to the phone's own
  wallet, and its kept authorization makes a later tap prompt-free. On any
  phone, Phantom and Solflare by their app links and any other wallet over
  plain MWA. The judged connect and sign flow.
- **EVM**: WalletConnect to any EVM wallet app on the phone (0.14.0,
  `src/trade/wc.ts`): WalletConnect's UniversalProvider without its web
  modal, paired by each wallet app's own link (MetaMask, Trust Wallet,
  Rainbow, Coinbase Wallet, OKX Wallet) or the plain `wc:` link for any
  other, announced to wallet.js as EIP-6963 wallets. The project id and the
  networks come from DiDo's public config at start; reads go to each
  network's RPC, signatures bring the wallet app up and it sends the person
  back by `dido://w/wc`.
- One person, both wallets, linked by sign-in the way DiDo does it.

## Phases

| Days | Phase | Done when |
|---|---|---|
| 5–7 Dec | 1. App shell, engine, pipeline, scan card, chart, watchlist | First APK on the test phone scans a token on every chain |
| 7–9 Dec | 2. Mobile Wallet Adapter, Solana buys and sells, SOL-paid buys of EVM tokens | A buy signed in the Seed Vault lands |
| 9–11 Dec | 3. WalletConnect for EVM, holder map screen | An EVM sale signed in a phone wallet lands |
| 11–13 Dec | 4. Widget, alerts, camera, haptics, Genesis tier, SKR | The demo story runs end to end |
| 13–15 Dec | 5. Release signing, dApp Store files, README, demo video | Submitted |

## Submission checklist

This repository is the submission to the hackathon's CoinGecko application
(owner, 2026-12-06); CoinGecko's reviewers judge the work from it.

- [ ] `main` carries every build (each session's PR merged)
- [x] README: what the app is, CoinGecko as the backbone (reads, Analyst key
      on DiDo's backend), what is new vs reused, install and build, all true
- [ ] Latest APK attached to a GitHub release, linked from the README
- [x] Screenshots of home, garden, token screen, holder map, trade sheet
- [ ] Demo video (under 3 minutes), linked from the README
- [ ] `NEW_WORK.md` lists every monorepo change made for the app, dated
- [ ] No secrets, no personal details in the repository or the APK
- [ ] Release-signed APK (not the debug key) for the dApp Store

## Must not touch

- No third engine or holder-map copy (DigitalDon's golden rule): both are
  extracted, the generated files are not committed.
- No key in the APK: the CoinGecko key and trading secrets stay server-side.
- No change to how the bot or the Web Analyzer behave. DiDo-backend changes
  (CoinGecko relay, a native client's sign-in) go through the monorepo with
  their own version bumps.
- The brand stays DiDo's: ink on paper, with DiDo's documented exceptions
  (token ground, mint/coral candles and PnL, wallet logos).

## Decisions

- 2026-12-05: React Native (Expo) over Kotlin: the engine is JavaScript and
  must not be ported by hand. Over a web wrapper: the track asks for a native
  app.
- 2026-12-05: Multi-chain, Solana-first (owner).
- 2026-12-05: Extending DigitalDon is allowed; the README lists exactly what
  is new (hackathon rule: "Only new work. Build from 1 Dec onwards, and if you
  extend an existing project, say in the README exactly what is new.").

- 2026-12-05: App open to everyone; the web beta's holder pass stays on the
  web (owner). The app signs in as a declared native client (dido-backend
  0.38.0, `NATIVE_CLIENTS`).
- 2026-12-13: Phantom connects its Solana account only (owner). Phantom's
  app links, the documented way in for a native app, carry Solana alone
  ("Currently only Solana is supported for deeplinks", docs.phantom.com) and
  Phantom documents no WalletConnect, so its EVM account cannot be reached
  from the app. The EVM wallet chooser says so and names the wallets that
  work; opening DiDo inside Phantom's browser instead was considered and
  not taken.
- 2026-12-13: Seamless on every phone (owner): on a Seeker, Seeker Connect
  leads (one tap; its authorization is kept on the phone by the SDK, so a
  later tap needs no prompt, but nothing connects without a tap); on other
  phones, the best route for each wallet. The Seeker is told by the phone's
  own answer (`walletAvailability() === 'certified'`), not its model name.

## Open

- The holder map on the phone: embedded web view (one implementation),
  built in 0.4.0; native later only by a new decision.
- dApp Store publisher account and the release signing key: the owner's.
- Sign-in from the app: built (dido-backend 0.38.0). Live once that release
  is merged and `NATIVE_CLIENTS=net.digitaldon.dido` is set on DiDo backend.
