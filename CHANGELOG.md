# Changelog

## [0.21.5] - 2026-12-16

The home field keeps its frame rate under a pinch.

### Changed
- **Zooming and dragging the discovery field stay smooth.** What every pick
  reads from the zoom (the capsule's size, the word's fade, the drift's calm
  close up) is now worked out once for the whole field instead of once per
  pick, so a pinch's frame moves the camera and a handful of values. The
  field's slow drift holds still while a finger moves it or it glides on, and
  carries on from where it stopped.
- **The faint field draws in one batch.** The let-go tokens are pictures of
  plain circles the GPU draws together at any zoom; before, each frame of a
  pinch cut a path of hundreds of circles into triangles again. The dashed
  rings around the picks are cut once instead of on every frame.

## [0.21.4] - 2026-12-16

The home field moves more smoothly.

### Changed
- **The discovery field runs smoother.** Its slow drift and the water behind
  it now draw at a steady 30 frames a second, as DiDo on the web does, while
  zoom and drag still follow your fingers at the screen's full rate. The
  faint field of let-go tokens is built once in eight drifting groups instead
  of being redrawn bubble by bubble every frame, and a pick redraws only when
  something it shows changes, not on every minute's price refresh.

## [0.21.3] - 2026-12-16

The home field no longer jumps sideways as a pinch ends.

### Fixed
- **Lifting your fingers after a pinch leaves the field where it is.** On
  Android, the zoom kept following the one finger still down while the other
  lifted, and the field jumped sideways by about half the distance between
  your fingers. The zoom now reads both fingers' positions itself and moves
  only while two fingers are down, like the holder map. It starts again from
  where it is whenever a finger lands or lifts.

## [0.21.2] - 2026-12-14

Pinch-zooming the home field is smooth, like the holder map.

### Fixed
- **The field stays under your fingers while you pinch.** A pinch now stops the
  field's way back home if it was still moving. Before, the two pulled at the
  zoom together.
- **Letting go of a pinch no longer sends the field gliding** with the two
  fingers' speed. A one-finger drag still glides on.
- **Lifting one finger no longer jumps the field** by the distance between the
  fingers' middle and the finger left down.
- At the deepest zoom or the field's edge, the pinch starts again from there,
  so turning back answers at once.

## [0.21.1] - 2026-12-13

Solana buys and sales have a second route.

### Changed
- DiDo's trade modules move to dido 0.109.1 (`engine.lock` at DigitalDon
  f3d4f78; bambini-tech/DigitalDon#524, #525 and #526, with dido-backend
  0.48.1). When Jupiter cannot be asked, the backend quotes a Solana buy or
  sale through Relay. The app's own check before signing now accepts that
  trade: Relay's solvers paid exactly the stated fees, within the cap, and a
  sale's output split by Relay's fee taker, to you and a listed solver only.
- An outage message names the step that failed, instead of "the trading
  services did not answer".

## [0.21.0] - 2026-12-13

Sell across Solana and EVM, as on dido.surf.

### Added
- **A sale can pay out on the other kind of network.** Sell a token on an
  EVM network and get USDC in your Solana wallet, or sell a Solana token and
  get the EVM network's dollar stable in your EVM wallet, in one step. The
  payout network is chosen in the sheet's "you get" picker, and it is offered
  only with both wallets connected.
- **The wallet that is paid signs in first.** The quote names it, and the
  app checks the quote pays exactly that wallet before anything is signed.
  The sheet's note names the wallet (short address), and says that a payout
  that fails comes back as a dollar stable on the network sold on.

### Changed
- DiDo's trade modules move to dido 0.108.0 (`engine.lock` at DigitalDon
  1636a56, bambini-tech/DigitalDon#523, with dido-backend 0.47.0).

## [0.20.1] - 2026-12-13

Cross-chain buys paid on Solana fit and hold, as on dido.surf.

### Fixed
- **A Solana token paying for a token on an EVM network through a long swap
  route goes through** (BioLLM for AUTONOMO on Robinhood Chain was refused
  as "no way to trade this"). DiDo's trade modules move to dido 0.107.1
  (`engine.lock` at DigitalDon 3008180): the page's transaction check now
  reads the accounts Relay loads from its own lookup table at pinned
  positions, which is what lets a long route fit one Solana transaction.
- **A cross-chain quote waits up to 25 s** where a service is slow, and the
  backend asks once more where one did not answer.

### Changed
- The app's link to DiDo's trade modules gains `track` (DiDo's usage count of
  trading steps, new in dido 0.104). The app counts nothing: it is a no-op,
  so nothing leaves the phone.

## [0.20.0] - 2026-12-13

The best wallet connection on every phone, and one tap on a Seeker.

### Added
- **Connect with Seeker.** On a Solana Seeker, the wallet chooser leads with
  "Connect with Seeker" (Solana Mobile's Seeker Connect): straight to the
  phone's own wallet, without the generic chooser. After the first approval,
  a tap reconnects without another wallet prompt, also after the app was
  closed; disconnecting forgets it. Nothing connects by itself when the app
  opens: it is always your tap. Phantom, Solflare and any other wallet stay
  under it.
- On every other Android phone the best route stays: Phantom and Solflare
  by their own app links, any other Solana wallet over Mobile Wallet
  Adapter, EVM wallets over WalletConnect.

### Changed
- Whether the phone is a Seeker is now the phone's own answer (Seeker
  Connect's `walletAvailability`, "certified"), asked once at start without
  opening anything, and never waited on for more than 1.5 s. A phone that
  looks like a Seeker by its model name but does not answer keeps its Seed
  Vault over plain Mobile Wallet Adapter first, as before.
- Every Seeker signature goes through the same checks as every wallet: the
  transaction is read by DiDo's check before the wallet is asked, the answer
  must carry exactly that message signed by the connected key, and the held
  authorization must still name the connected account.
- New dependency: `@solana-mobile/seeker-connect-react-native` 0.2.0
  (pinned), over Mobile Wallet Adapter's Android client library.

## [0.19.0] - 2026-12-13

Your position and your trade history, as on DiDo on the web.

### Added
- **Your position on every token you hold.** While a connected wallet holds
  the token on screen, a line over Buy and Sell shows what it is worth and
  its profit or loss. Tap it for the position card: value, PnL in dollars and
  percent, how long it is held, where the entry sat on DiDo's plan, and, once
  the wallet signs in (a message, never a transaction), DiDo's own records:
  average entry, unrealised, realised and total PnL, fees paid, cost basis
  and every fill. Tokens bought elsewhere take an entry price of your own,
  marked as yours. Sell 25%, 50% or all, or buy more, from the card. DiDo
  never invents a PnL: without records or an entry of your own it says
  "entry unknown". After a fill the position is read again on its own.
- **Trade history with export.** Every buy and sell a wallet made in DiDo,
  newest first: what was bought or sold, what paid for it and on which
  network, the price, DiDo's fee, the route, cross-chain or not, and a link
  to each transaction. Totals on top (trades, volume, bought, sold, fees).
  Export as CSV (Excel, Numbers, Google Sheets) or JSON through Android's
  share sheet: Drive, mail, Files. Private to the wallet's own sign-in. With
  both a Solana and an EVM wallet connected, switch between their histories.
  It opens from the position card and from the portfolio.

### Changed
- The wallet a trade and a position read is the one matching the token on
  screen (Solana for a Solana token, EVM for an EVM one), as on DiDo's page,
  so the position shows with both wallets connected.
- The EVM wallet chooser says that Phantom and Solflare connect their
  Solana account only, and names the wallets that connect for EVM tokens
  (MetaMask, Trust, Rainbow, Coinbase, OKX). Phantom's app links, the way a
  native app reaches it, carry Solana alone, so its EVM account cannot be
  reached from the app.
- DiDo's `history.js` joins the trade modules extracted from DigitalDon at the
  same pinned commit; only the trade bundle's hash in `engine.lock` changed.
  Two Expo modules join for the export: `expo-file-system` and `expo-sharing`.

## [0.18.1] - 2026-12-10

A security and robustness pass before the hackathon submission.

### Fixed
- **Trading with Phantom by its app link works when Phantom adds its own
  safety checks.** Phantom adds Lighthouse assertions to what it signs; the
  app refused every such answer as "Phantom changed the transaction", the
  refusal DiDo on the web stopped making on 9 December. A change that is
  nothing but the wallet's own guards is now taken, as DiDo's own check
  decides; any other change is still refused and nothing is sent.
- **A chart that did not load says so.** When the market data did not
  answer (no network, a rate limit), a token read "not enough chart history"
  and Buy and Sell disappeared without a word. It now says the chart data did
  not answer, with a button to read it again, on the chart, the plan and
  under the price. A chart timeframe that did not load, and the field card's
  24 h line, say so too and are asked again, never kept as "no candles".
- **Trading and CoinGecko come on when the network does.** A start without
  the network (or with DiDo's backend or dido.surf away) left trading, the
  CoinGecko relay and the EVM wallets off until the app was restarted. The
  app now asks again when the phone is back online, when it comes back to the
  front, and a few times on a timer; Buy and Sell, Discover's CoinGecko lists
  and the WalletConnect wallets appear on their own.
- **Buy and Sell work after a visit to another token.** Opening a token from
  a wallet's holdings and coming back left the first token's Buy and Sell
  without a token behind them.
- **A holding tapped in a wallet sheet opens in front.** From the holder map
  (or its full screen) the token opened behind the wallet sheet; the sheet
  now closes first.
- **Cancelling a search cancels it.** A search still running after Cancel
  could open its token over the home a few seconds later.
- **Back from a screen opened by a link goes home** instead of doing nothing
  (a token, a wallet, the portfolio, the field).
- An unknown price or market cap shows "–", never "$0" or "$NaN" (a new pool
  without a market cap).
- A portfolio filtered to a chain that a read again did not list goes back to
  every chain, never "$0.00 · Nothing worth a dollar".
- Groups that could not be traced say so on the holders page, never "groups
  on their way" for good.
- Discover keeps its list when a pull to refresh fails, and never shows one
  tab's list under another's name.
- Coming back to the home within 20 seconds of its last price read, with
  every token priced, asks for no prices again; the minute's read stands.
- A huge PnL percentage is written short (42K%, never +4200000%).

### Security
- **Every wallet's answer is checked, Mobile Wallet Adapter's too.** A
  signed transaction must carry the message that was checked, signed by the
  connected key; a sign-in signature must verify against that key. The app
  links had these checks; the Seed Vault and other Mobile Wallet Adapter
  wallets now have them as well. One module for both (`src/trade/signed.ts`).
- **Fewer permissions.** Storage and drawing over other apps are removed
  from the APK (they came with the app template, nothing used them); the app
  asks for the network and vibration only.
- **Links into the app are read strictly.** A token link must name a token
  address (otherwise the page says so and offers Back); a wallet link's
  token, chain and ticker are kept only when they are one, so a link cannot
  put words of its own on screen.
- A WalletConnect wallet the app does not list may bring itself up only by
  its own app scheme or an https link, never this app's, an intent, a file
  or a phone number.
- A pool address is always one path segment in a market read, and a token's
  X handle is used only when it is a handle.

### Developer notes
- `src/trade/signed.ts`: `checkSignedTx` (signature count, the connected
  key's signature, the same message or `VERIFY.guardedOnly` handed in with
  `setGuardCheck` by `src/trade/index.ts`; strict until then) and
  `checkSignature`. `deeplink.ts` and `mwa.ts` both use it; CLAUDE.md's rule
  names the one exception.
- `mwa.ts` forgets its auth token when the wallet refuses it
  (`ERROR_AUTHORIZATION_FAILED`), so the next tap authorizes afresh.
- `pipeline.ts`: the candle reads return whether a source answered;
  `Read.retry`; `fetchChartOhlcv` throws when nothing answered.
- `trade/index.ts`: `readFeatures` reports whether the backend answered and
  `readWcConfig` tells "no answer" (undefined) from "no WalletConnect" (null);
  what did not answer is asked again (`askAgainLater`: NetInfo, AppState and
  a 15 s / 60 s / 180 s timer) and `featuresBus` draws the screens again;
  `leaveTokenOnScreen` with the token page's `useFocusEffect`.
  `data/config.ts`: `marketBus` for Discover.
- `app.json`: `blockedPermissions` (SYSTEM_ALERT_WINDOW,
  READ/WRITE_EXTERNAL_STORAGE), `userInterfaceStyle` "dark" (the app is dark
  only).
- Tests: `test/mwa.test.mjs` (new), `test/pipeline.test.mjs` (new),
  `test/deeplink.test.mjs` (the guards, with DiDo's own check).

## [0.18.0] - 2026-12-10

### Added
- **Price changes and PnL in mint and coral, everywhere.** A rising price
  or a profit reads mint, a falling one or a loss coral, as DiDo on the web
  draws them: the price over Buy and Sell on a token page and its full chart,
  search results, Discover's lists, the home's trending capsules and watched
  tokens, the field's cards, a wallet's holdings (their 24h change) and
  every PnL figure. A change that rounds to 0.0% stays muted with "·".
  Prices, values and tickers stay ink.

### Developer notes
- One helper, `tintOf` in `src/ui/theme.ts`; `Change` (`bits.tsx`), the
  home, Discover, the field and `WalletBook` use it. The field's `pctTxt`
  now shows '·' for a change that rounds to 0.0, like the home's.
- CLAUDE.md's brand section records the decision (price changes take the
  tints; only the figure, never a control or the chrome).

## [0.17.1] - 2026-12-10

### Fixed
- **A wallet's open PnL counts what it holds.** The wallet total took
  CoinGecko's wallet-wide figure, which also counts tokens below the dollar
  floor (a sold-out position's leftover), so a wallet holding one received
  token read "▼ -$1,753 open PnL on 0 of 1 holdings, against $0.00 paid".
  It now adds up the holdings on screen only, and shows no open PnL when
  none of them has a cost.
- **A sold-out position says so.** "This wallet in $TOKEN" read "OPEN
  ▼ -$0.00" for a position closed to the last unit; it now reads "sold
  out", and the "No $TOKEN in this read" line above it is gone.
- A change that rounds to 0.0% shows no direction ("· 0.0%", never
  "▼ 0.0%") in Trending and Discover; a holding without a 24 h move drops
  its "+0.0% 24h".
- Discover's heading is centred like every other section's, CoinGecko's
  logo beside it.

### Added
- **CoinGecko fills the token page's gaps** (its token info, read once per
  token):
  - the token's logo when the pool carries none (the head, the sheet, the
    watchlist, opened lately), so $PENDLE on Arbitrum no longer shows "PE";
  - the safety answers DigitalDon's own read leaves open: "Can you sell
    it?" (CoinGecko's honeypot check, which covers most EVM tokens), and
    mint and freeze authority on Solana. DigitalDon's answer always comes
    first; CoinGecko's fills only a "no data";
  - "How does CoinGecko rate it?": CoinGecko's trust score out of 100 and
    whether it is verified;
  - "data by CoinGecko" under the checks when one came from it.
- The portfolio's first screen credits CoinGecko for wallet scans.

### Developer notes
- Found walking every section on an Android 14 emulator (home, field and
  its full screen, cards, help, Discover's four tabs, search, token page
  with the map and its full screen, chart, holders, safety, pool, plan, the
  trade sheet, a holder's wallet, the portfolio, watching, opened lately),
  with dido-backend 0.43.0 live.
- `src/data/cginfo.ts` (new): `networks/{net}/tokens/{addr}/info`, on the
  relay or keyless, memo of 64. `checksOf(holders, cg)` fills only a
  `none` answer and marks it `cg`.
- `merge()`: open PnL = per-token unrealized of the shown holdings with a
  cost (plus the bot's on uncovered chains); `pnl` stays the bot's (or null)
  when none.
- Tests: the open PnL rule, the token-info parser (41 in all).

## [0.17.0] - 2026-12-09

### Added
- **Wallet scans read CoinGecko first.** The portfolio and a wallet opened
  from the holder map now draw from CoinGecko's wallet API, on every EVM
  network the app offers and Solana, usually in seconds:
  - each holding's value, price and 24 h change;
  - profit and loss against the average buy price, and the PnL already
    taken ("Taken" under the wallet's value);
  - DigitalDon's own scan still runs beside it and fills in what CoinGecko
    does not cover: Mantle, Quai and Elysium, the "sent unasked" spam flags,
    dust and NFTs. Either read alone still draws the wallet.
- **A holder's trades in the token on screen.** A wallet opened from the
  holder map shows "This wallet in $TOKEN": its open and taken PnL there,
  its average buy, how many buys and sells for how much, and its latest ten
  trades (▲ buy in mint, ▼ sell in coral), also when it has sold out.
- **Discover on the home**, under CoinGecko's logo: Trending (pools
  trending across networks), Gainers (the day's biggest movers with real
  liquidity and trading, honeypots and low trust scores left out), New
  (the most-traded pools of the last three days, majors and stables left
  out) and Most searched, all on the app's chains; a tap opens the token.
  The bot's Trending strip and field stay.
- **CoinGecko credited where its data shows**: its mark and "data by
  CoinGecko" on the chart, the pool page, the portfolio, a wallet's sheet
  and Discover, one tap from CoinGecko's API page.

### Changed
- **Both connected wallets join the portfolio by themselves**, wherever they
  were connected (the trade sheet, the token page or the portfolio): an EVM
  wallet and a Solana wallet read together as one book, with one read for
  the pair. Before, only the portfolio screen added the connected wallet,
  and only one of the two.
- The README makes CoinGecko the star: what each API in the app does, and
  how the app uses the Analyst plan.

### Developer notes
- Needs dido-backend 0.43.0 (DigitalDon), which allows the wallet paths on
  the market relay and says `market.wallets` in `/v1/features`. Without it
  the app reads as 0.16 did (the bot's scan, the trending list only).
- `src/data/cgwallet.ts`: balances (`value_usd_min=1`, 100 a page, at most
  5 pages), PnL (300 tokens), a wallet's trades in a token (25). One VM per
  address. Wallet reads go through the relay only (`walletsOn()`), never
  keyless.
- `src/state/book.ts` `merge(raw, cg, at)`: CoinGecko's rows first, the
  bot's logo and spam flag on a matching row, the bot's other rows kept,
  chain totals recomputed; PnL = CoinGecko's open PnL plus the bot's on the
  chains CoinGecko does not read, against both bases. A token only
  CoinGecko lists in a pool under $2,000 counts as sent unasked until
  trusted. The CoinGecko read is saved with the book (`cg`).
- `joinWallets()` in the root layout replaces the portfolio screen's own
  effect.
- `src/data/discover.ts`, `src/ui/Discover.tsx`: 90 s per list in the app;
  Gainers, New and Most searched need the relay and hide without it.
- `src/ui/partners.tsx`: the partner-mark exception is written in
  `CLAUDE.md`.
- `test/coingecko.test.mjs`: the merge and the Discover filters.

## [0.16.1] - 2026-12-09

### Changed
- **The holder map's "still tracing" note is small and stays out of the
  way.** 0.16.0 covered the whole map with a card from the first second, so
  it also hid the logo animation the map loads with. Now:
  - the logo animation plays on its own, as before;
  - the bubbles then draw as before;
  - while their connections are still being traced, a small glass note at
    the foot of the map says so ("Tracing wallet connections · groups and
    links draw in when done"), with a timer;
  - it lets every touch through to the map and leaves when the groups draw
    in. It does not show at all when the groups come from the cache.
  - If tracing fails, the same small note says no groups could be traced.
- **No more "beta".** DiDo goes public, so the app no longer calls itself
  a beta. The trade sheet's note under the confirm, the terms before a first
  trade ("DiDo is new software", no "in beta") and the size-limit messages
  all lose the word (DiDo 0.103.3's wording).

### Developer notes
- `MapLoading` takes `drawn: 'none' | 'base' | 'full'` (what the page has
  drawn, from its `mounted` message) and shows only for `base`. The veil,
  the step list and the touch block are gone; the note is `pointerEvents
  none` at the map's foot (bottom 48, clear of the block's filter chips).
- `engine.lock` moves to DigitalDon e6272b0 (dido 0.103.3): terms and limit
  messages without the beta, no new host needs. The one beta string left in
  the trade modules is the `pass_required` error, which the backend never
  sends a native client.
- `test/repo.test.mjs`: the app's own files (`src/`, `app.json`, generated
  files aside) say nothing of a beta; Solana's `mainnet-beta` cluster name
  is the one exception.

## [0.16.0] - 2026-12-09

### Added
- **The holder map says when it is still working.** The top wallets draw
  in seconds, but which of them belong together takes up to a minute or
  two to trace. Until it is done, the bubbles stay visible under a veil,
  and a card over them says what is happening:
  - its steps: top holders read, connections being traced, groups still to
    draw;
  - how long it has been at it;
  - that the bubbles standing apart do not yet mean the wallets are
    unconnected.
  It lifts as the groups draw in. The same card shows on the full-screen
  map. If tracing fails, a note on the map says that no groups are shown
  because none could be traced, not because there are none.

### Fixed
- **Pinch zoom on the holder map follows your fingers.** It used to race
  ahead of them: a small spread shot far in, and closing the fingers did
  not bring it back. Now the map zooms exactly as far as the fingers
  spread, in and out, so a spot is easy to zoom onto (DigitalDon webapp
  2.13.1, the map's own fix).
- **A Phantom sale on Solana is no longer refused** because Phantom added
  its own safety checks to the transaction (DiDo 0.103.1's fix, now in the
  app's trade modules).

### Removed
- **BNB Chain is off in the app for now.** DigitalDon's sources do not
  cover BSC well enough for the holder map and the holder reads, so the app
  no longer offers what it cannot show in full:
  - BSC tokens no longer appear in Trending, the home field, the board's
    lists or search.
  - A link to a BSC token says the app does not cover BNB Chain yet,
    instead of opening a page without its holders.
  - Watch and Opened lately no longer list BSC tokens. Watched ones stay
    saved on the phone and come back when BSC does.
  - A wallet's BSC holdings are left out of the portfolio and the wallet
    sheet, and its value and open PnL are summed from the other chains.

### Developer notes
- `src/data/config.ts`: `OFF_CHAINS` (`bsc`, with its aliases) and
  `chainOn()`. `bsc` is out of `SUPPORTED`, `GT_CHAIN` and `CHAIN_ROW`, so
  the pipeline's pair resolution, search and the board filter (all on
  `SUPPORTED`) drop it.
- Gated with `chainOn()`:
  - the token route, before any read;
  - `state/watch.ts` (off rows kept aside and saved back);
  - `state/recent.ts`;
  - `state/book.ts`'s `trim`, which handles both the portfolio and the wallet sheet.
- `book.ts`'s `rollup()` sums the wallet's PnL again from the chains still
  shown (the bot's roll-up is a sum of each chain's own); with no per-chain
  PnL to sum it says none rather than a figure that counts hidden holdings.
- `ui/HolderMap.tsx` `MapLoading`: drawn over `MapView` (the page's map
  and the full-screen one) while `useHolders` is in `base` or `full`, and
  after the groups arrive until the page says it drew them (`mounted` with
  `full: true`, handed up through `MapView`'s new `onDrawn`).
  It fades in and out with React Native's own `Animated` (a Reanimated
  `entering` fade left it invisible over the WebView on Android), stays
  mounted through the fade-out, sits at zIndex 5 and blocks touches. A
  failed tracing with the base drawn gets the bottom note instead.
- Fixed: a map could end up without its groups. The page's driver called
  the loader's `finish` once for the top holders and again for the groups.
  The second call answered at once, then the first one's late callback
  drew the groupless map over the grouped one. The driver now waits out
  the one fade and draws whatever arrived last (`want`, `fading`). The
  driver and its frame hold moved to `ui/mapDriver.ts`.
  `test/mapdriver.test.mjs` plays the race against a stub block, and it
  fails on the old driver.
- `engine.lock` moves to DigitalDon 675d90e (webapp 2.13.1, dido
  0.103.2). The holder map's pinch scales from the zoom it started at,
  instead of compounding on every move. Measured in Chromium: a 1.1x
  finger spread read 170% before and 110% after. The trade modules carry
  DiDo 0.103.1's Lighthouse guard check (`verify.js`, `flow.js`), with no
  new host needs.
- `test/repo.test.mjs` holds BSC off: it must stay in `OFF_CHAINS`, stay
  out of the three lists, and every way in must stay gated.

## [0.15.0] - 2026-12-09

### Added
- **The field reads like a map.** A pick's height is still its room to
  the sell level; across, it now sits by its last hour: to the right if it
  rose, to the left if it fell, in the middle if it held. Faint guides mark
  +25 %, +50 % and +100 % and the flat hour, and the glass says what the
  axes mean ("more room to the sell level", "falling 1h", "rising 1h"). The
  hour comes from the live prices; when a pick's hour moves it, it glides to
  its new place. Home and full screen alike.
- **Token logos in the glass.** Each pick carries its token's logo inside
  its glass bubble, under the light and the rim, so the field is a field of
  tokens you recognise. A logo that does not load leaves the plain glass.
- **A richer card on the first tap.** The token, its price and 24 h change,
  then its last 24 hours as a line (mint when the day is up, coral when
  down; hourly candles from CoinGecko's on-chain data, read once per token
  and kept five minutes), and for a pick, where the price sits between its
  buy zone and its sell level, with the three figures under it. **☆ Watch**
  keeps it on the home's watchlist with the board's plan, so its verdict
  shows straight away; **Scan token** opens the scan as before.

### Changed
- The home's price read keeps each token's 1 h change and the pool it was
  priced on (for the map and the card's line). Logos are asked at the size
  a bubble needs (128 px, not 800).
- The field's help texts explain the map.

## [0.14.0] - 2026-12-08

### Added
- **EVM wallets on the phone, through WalletConnect.** MetaMask, Trust
  Wallet, Rainbow, Coinbase Wallet and OKX Wallet connect by name: the
  wallet app opens on its own link, you approve there and come back to
  DiDo. **Other EVM wallet** offers every WalletConnect wallet installed.
  A wallet that is not installed says so, with a way to get it. Every
  signature is the wallet app's own prompt; DiDo opens it for you.
- **Both wallets at once.** A Solana and an EVM wallet stay connected side
  by side. The trade sheet shows them under its head: tap one to
  disconnect it, or **+ EVM** / **+ SOL** to connect the other kind
  without leaving the sheet.
- **Cross-chain trading, as on dido.surf.**
  - **Pay with**: everything your wallets hold that can pay for the buy,
    on this network and on your other ones, with what each is worth and
    why one cannot pay (too little, kept for fees, over the cross-chain
    limit); search it, paste a token address to pay with any token, or
    **Let DiDo pick** the cheapest way. The total you can spend, across
    networks, sits on top.
  - **Get paid in**: a sale can be paid out on another network.
  - **Gas for later**: a cross-chain buy into a network where you hold no
    gas can bring some with it, so you can sell there later.
  - The trade's **steps** while it lands (confirm, deposit, fill, in your
    wallet), and what happens if a fill fails (the deposit comes back).
  - **Details**: the route said in full, the least you get, and slippage
    of your own (auto, 0.5 %, 1 %, 3 % or any).
  - A refused trade offers its way out: the other coin, the largest buy
    your wallets cover, or signing in to receive.
- The portfolio can connect an EVM wallet too, and a connected EVM wallet
  joins it as the Seeker's does.

### Changed
- The trade sheet's button says the whole trade, with what pays and where
  ("Buy $50 of FIONA with ETH on Base").
- New dependencies: `@walletconnect/universal-provider` and
  `@walletconnect/react-native-compat` (2.26.1, pinned), with
  `expo-application`, `react-native-get-random-values` and
  `@react-native-community/netinfo`, which they need on a phone.

### Developer notes
- `src/trade/wc.ts`: WalletConnect's UniversalProvider without its web
  modal, one shared connection, one EIP-1193 provider per wallet app,
  announced to wallet.js as EIP-6963 wallets (`dido-wc-<id>`), so the
  extracted trade modules run unchanged. Pairing opens the wallet's link
  on `display_uri`; back in the app without approval for 9 s cancels
  (4001); a session left from an earlier run is ended at start, never
  reused. `eth_accounts` / `eth_chainId` and network switches answer
  locally (4902 for a network the wallet did not approve); reads go to the
  network's RPC; `personal_sign`, `eth_sendTransaction` and
  `eth_signTypedData_v4` go to the wallet and bring it up. The wallet
  sends the person back by `dido://w/wc` (`+native-intent` keeps it off
  the router).
- The WalletConnect project id and networks come from DiDo's public
  `/api/config` (`walletconnect`) at start; nothing is hard-coded. Without
  it, EVM wallets stay off and the sheet says so.
- `test/wc.test.mjs`: 9 tests against a played WalletConnect provider and
  through wallet.js itself (found as EIP-6963 wallets, connect, disconnect).

## [0.13.1] - 2026-12-08

### Fixed
- **The chart follows the finger from the first move.** A drag or a pinch
  on the chart, and a drag on either axis, waited for the double tap (back
  to the latest candles, or fit the axis) to give up, which happened only
  when it timed out, half a second after the touch. The double tap now
  gives up as soon as the finger travels 8 px, so the chart moves at once;
  double tap, hold for the crosshair and the axis drags work as before.
- **A tap on a bubble in the field shows its card at once.** It waited
  240 ms to rule out a double tap. The card now shows on the first tap, and
  a second tap on the same place within 300 ms still opens the token (or
  flies in, on open water).
- **A token opens without a stutter.** The holder map's web view and the
  Holders, Safety, Pool and Plan pages were built during the screen's slide
  in, on the same frames as the chart. The slide and the chart come first
  now; the map and the four pages follow as soon as the slide has finished.
- **The chart gets every frame while the map is covered.** With the sheet
  raised, or the chart full screen, the holder map and the water behind
  them kept animating. Both now hold still while covered and carry on where
  they stopped when the sheet lowers. (The map's page is unchanged: the app
  holds its animation frames from outside.)
- **The full-screen chart opens at once**, without the fade, and a second
  opening draws it straight away at the height it measured the first time.

## [0.13.0] - 2026-12-08

### Added
- **Copy a wallet's address in one tap.** The wallet sheet's head has a
  **COPY** chip beside ↻ and ✕; it fills and reads "✓ COPIED" for two
  seconds, with a light haptic. A tap on the address itself copies it too,
  and a long press shares it (a tap used to open the share sheet).

### Changed
- The wallet sheet's head is two lines: the label with COPY and ↻ on the
  close button's line, then the full address across the width, so a
  Solana address stays readable instead of shrinking beside the buttons.
- `expo-clipboard` (~58.0.4) is a new dependency.

## [0.12.0] - 2026-12-08

### Added
- **A wallet in the Holders list opens in place.** Tap one and a small panel
  rolls out under it: what it holds in dollars, its group and its links,
  then **Scan wallet** and **Show on map**. The list stays where it is
  (a wallet near the foot of the screen scrolls up until its buttons clear
  the system bar); tap the wallet again to fold it away.
- **Scan wallet** opens the wallet's sheet over the list; close it and you
  are back in the list where you were.
- **Show on map** lowers the sheet and flies the map to that wallet: it sits
  in the middle of the field, at least twice as close as the whole map,
  framed with its group and the wallets linked to it nearby (a wallet on its
  own keeps some field around it, so you see it stands alone). It is ringed
  in ink and swells once; its group and links stay lit, everything else
  dims. Raise the sheet again and the list is as you left it.
- **Every wallet on the map is in the list** (the map's top 40, not 20),
  each with its group's letter, the same letters as the map's group pills.

### Changed
- The chart's hint is shorter ("HOLD FOR CROSSHAIR · DATA BY COINGECKO"), so
  the CoinGecko credit is never cut off on a narrow phone.
- Engine lock moved to DigitalDon 457898b (webapp 2.13.0, DiDo 0.102.4):
  the holder map's `focusWallet`, and DiDo's cross-chain buy fixes in the
  trade modules. The trade sheet reads the coin a buy is typed in from the
  flow (`unitChain`), as DiDo's does.

## [0.11.0] - 2026-12-08

### Added
- **A wallet opens as a sheet over the page you were on.** "Scan wallet"
  on the holder map (or on a wallet picked from Holders) slides the wallet
  up over the token page, or over the full-screen map. Drag it down by its
  head, tap ✕ or above it, or press back: you are where you started, the
  map, the tab and the sheet as you left them, ready for the next wallet.
  A tap on its handle closes it too.
- **A chart that handles like DEX Screener's.** Hold a finger on it and a
  crosshair follows from candle to candle: the price and the time are
  marked on the axes, and the top of the chart reads that candle's price,
  its change, the market cap at that price and how long ago it was.
- **Drag either axis to size the chart your way**: the price axis up or
  down to stretch or squeeze the prices, the new time axis sideways to
  widen the candles or fit more in. Double-tap an axis to fit it again.
- The time axis labels round times (the hour, the day) and moves with the
  candles. Hairline price grid. Once the prices are set by hand, one finger
  moves the chart any way; fitted, the prices follow the candles. The chart
  in the sheet is taller on a tall phone.

### Changed
- **The wallet's head is DiDo's**: what the wallet is to the token
  ("$FIONA holder") and its address (tap to share), then the numbers. The
  paragraph of explanation is gone, and so is the long wait text.
- **The token page's sheet rests on the price, the market cap and Buy /
  Sell only.** DiDo's verdict and the score ring moved to the top of the
  Plan page, next to the plan they come from.

### Fixed
- **A live update no longer throws the chart back to the latest candles**:
  a view you panned or zoomed stays where you left it, and at the live edge
  it follows the new candles.
- **A wallet opened from a token's map shows its holding of that token**,
  even in a wallet of thousands of tokens: the scan prices that token
  first (the bot's wallet scan 2.168.0). Before, the largest $FIONA holder
  showed no $FIONA. When a read finds none, the sheet says so.
- **Dollar figures read the same on every phone**: "$853,790", where a
  phone set to German showed "$853.790".
- A finger held on the map no longer selects its text.

## [0.10.0] - 2026-12-07

### Changed
- **A new token page, built for the phone.** The live holder map now fills
  the screen under the token's band. A sheet sits over it at the bottom
  with DiDo's verdict, the score as a ring, the price and Buy / Sell. Drag
  the sheet up halfway or all the way, or tap its handle; drag it down, tap
  the map, or press back to lower it again.
- **Swipe sideways through five pages** in the sheet: Chart, Holders,
  Safety, Pool and Plan. The tab underline follows your finger.
- **Holders**: the top 20 wallets, with a bar for each one's share. Tap a
  wallet and the sheet lowers while the map lights that wallet and opens
  its card, with "scan wallet".
- **Safety**: each check is written as the question a buyer asks ("Can you
  sell it?", "Can more be minted?"), with its answer. "No data" never
  counts as safe.
- **Plan**: the plan's buy zone, its sell level and today's price on one
  price ladder, then both plans and the score's reasons.
- The chart and the map still open full screen from their top-right
  button.

## [0.9.1] - 2026-12-07

### Changed
- **Opened lately drags left and right**, like Trending: one row of
  capsules instead of a block that grew with every token, and all 24
  recent tokens are in reach instead of 12.

## [0.9.0] - 2026-12-07

### Added
- **Connect Phantom or Solflare on any Android phone.** The wallet chooser
  names them: tap yours, approve in the wallet, and you are back in DiDo,
  connected. Signing a trade or the sign-in works the same way. On a
  Seeker, Seed Vault leads the list.
- "Other wallet" connects any Solana wallet app with Mobile Wallet Adapter.
- A wallet that is not installed says so on its button, with a way to get it.

### Changed
- The trade sheet and the portfolio use the same wallet chooser.

### Fixed
- On phones that are not a Seeker (a Samsung with Phantom), "Connect wallet"
  opened Phantom without connecting. Phantom and Solflare now connect
  through their own app links.

### Security
- Every answer from a wallet app link is checked before it is used: a
  signed transaction must be exactly the one DiDo checked, signed by the
  connected account, and a sign-in signature must match that account. A
  wallet that changed anything is refused and nothing is sent.

## [0.8.0] - 2026-12-07

### Added
- **Scan a wallet from the holder map**, as on dido.surf. Tap a bubble, then
  "scan wallet": the wallet opens on its own screen with everything it holds
  on every chain, its value and its open profit or loss against what it
  paid, and the token you came from on top. Each holding opens its own scan.
  Read only: the wallet is not added to your portfolio. Works from the map on
  the token page and from the full-screen map.
- **The chart moves like CoinGecko's and DEX Screener's**: drag the prices
  on the right up to stretch them or down to squeeze them; double-tap them,
  or tap AUTO, to fit them again. Swipe through time and pinch to zoom as
  before.
- **The chart full screen**: the button in its corner opens it on the whole
  phone, where one finger moves it any way, time and prices together, and
  the timeframes stay at hand.

### Changed
- **One place for full screen.** The home's field, the holder map and the
  chart each have the same button in their top-right corner; full screen,
  the same button in the same corner closes it. The "Full" and "Close"
  pills are gone.
- The portfolio and the new wallet screen share one view of a wallet's
  holdings.
- The volume bars stay a slim band on a tall chart.

### Fixed
- A token sent with its own "$" in the wallet views reads "$GAPPY", not
  "$$GAPPY".
- The field's count line stays on one line.

## [0.7.0] - 2026-12-07

### Added
- **In short**, right under the map: DiDo's verdict at today's price in one
  line ("Wait for a dip", "In the buy zone", "Not a buy") and one sentence
  on why, with the plan's buy and sell prices; then the safety checks DiDo
  shows on dido.surf (can you sell it, can more be minted, can tokens be
  frozen, is it owned, its tax). A "?" means no data, never safe.
- "? What is this" on the score: what the score means, and a plain line under
  each reading (trend, RSI, pattern, range).

### Changed
- A token's page opens on its holders: the live wallet cluster map, the same
  one as on dido.surf, leads the page, then In short, then the chart. Swipe
  sideways to move the map, pinch to zoom, tap a wallet for its story; one
  finger up or down still scrolls the page. ⤢ Full opens the map on the
  whole screen. Under the map, the top ten's share, the largest wallet, the
  share held in groups and a note on holder quality.
- The trade plan reads "buy at" and "sell at".

### Fixed
- The Buy and Sell bar is solid: the page no longer shows through it on
  phones with a transparent navigation bar.
- The pool's liquidity line wraps instead of being cut off on phones with
  larger text.

## [0.6.2] - 2026-12-07

### Fixed
- Android leaves the app's storage out of device backups, so the sign-in
  session for your DiDo records stays on the phone.

### Added
- A security policy (`SECURITY.md`): how to report a problem privately, and
  what the app promises: no key in the app, every transaction checked before
  your wallet is asked, the holder map locked to its own page.
- Checks on every change: a secret scan, a locked install, a dependency
  audit, the typecheck and the tests, with a read-only token and no secrets.
  Weekly dependency updates, grouped for review.
- Releases follow the version: a new version on `main` is tagged and
  published with its notes from this changelog.

## [0.6.1] - 2026-12-07

### Fixed
- Android's back button and back gesture go back a screen again. They used to
  close the app from any screen.
- A token's page scrolls again past the chart: the score, the trade plan and
  the pool were out of reach on Android.
- The pool's liquidity reads at full size: the real liquidity in the tile,
  the whole pool under it.
- The end of a token's page no longer hides under the Buy and Sell buttons.
- The chart's price axis is as wide as the token's price needs: a sub-cent
  price was cut at the screen's edge, and an axis price no longer sits on top
  of the live price's label.
- The score says its verdict once.
- The clock and battery stay readable when the home scrolls under them.
- A token whose ticker starts with "$" no longer shows it twice.
- The field's top pick no longer covers the line counting the picks.
- A portfolio whose holdings were all received, not bought, says there is no
  cost basis instead of reading on.

### Added
- A welcome on the first open: what DiDo is, what the field shows and what to
  tap, in three lines, on a Seeker in the Seeker's words.
- Search shows what to type and offers what is trending and what you opened
  lately, one tap away, and has its own GO button.

### Changed
- A token's page answers first: the score and the trade plan come right
  after the chart, then who holds it.
- Who holds it, drawn by the app: the top wallets as bubbles (ringed when in
  a group that moves together), the top ten's share, the largest wallet, the
  share held in groups, the groups and a note on holder quality. The full
  wallet map opens on a tap.
- Plainer words on the field and its cards: "4 picks of 721 tokens read",
  "the plan aims for +76%".
- Each pick card names its three prices, buy zone, sell at and now, in full,
  and no longer says its score twice.
- The portfolio says what it shows in plain words.
- Seeker first, any Android phone welcome. On a Seeker the wallet button reads
  "Connect Seed Vault", the phone's own wallet. On other phones it reads
  "Connect wallet" and works with Phantom, Solflare or any Solana wallet app;
  a phone with none gets a one-tap way to install one.
- The picks are larger on a phone's screen, easier to find and to tap.

## [0.6.0] - 2026-12-07

### Added
- The portfolio, as on dido.surf: a PORTFOLIO strip under the home's band
  shows your wallet's value and open PnL, and opens the whole portfolio.
  Connect the Seeker's wallet, or follow any EVM or Solana address read
  only (one of each, read together). Every chain at once: the total, the
  open profit and loss against what was paid, where the value sits, a
  filter per chain, every holding with its amount, price, value and its
  own PnL, one tap from its scan. Tokens sent to the wallet unasked are
  hidden until you trust them; dust, NFTs and chains not read are counted.
  The last read is kept on the phone and shows at once on the next start.
- The picks are drawn as DiDo draws them: glass spheres lit from the top
  left, a contact shadow, the grain of their holders inside (lumpier the more
  the top ten hold), and round each one a ring of light, the share of the
  planned move still ahead, drawing itself in to a glowing head. Solid in the
  buy zone, dotted while waiting for a dip, dashed at support.
- Under each pick a capsule with its name and the plan's upside, kept at
  reading size at any zoom; its state ("in the buy zone") fades in as you
  come close.

### Changed
- The field moves: every bubble drifts slowly and the picks breathe, and a
  fresh field rises into place. Close up the drift holds nearly still.
- Screens out of sight stop drawing (the water, the field), so the screen in
  front gets every frame.
- Two picks never overlap: their rings and capsules keep apart.

## [0.5.1] - 2026-12-07

### Fixed
- Token charts: a chart with fewer than four price zones (most tokens)
  failed to draw and showed "The chart did not load". Every chart draws again.
- The wallet cluster map's foot: the groups are small pills (A · 11.3%) that
  wrap, every group in view and one tap away, instead of cards scrolling past
  a pinned name card. The token's name and logo sit in the map's top line.
- A stray empty circle in the map's top-left corner is gone.

## [0.5.0] - 2026-12-06

### Added
- The field full screen (⤢ Full): the garden on the whole phone over the
  water, a space to fly through. Drag anywhere and it glides on, pinch up to
  14x, and the let-go tokens' names come up as you get close; every token the
  board read is there. Tap a bubble for its card, double-tap it to open its
  scan, double-tap open water to dive in there. Coming back from a token
  finds the field where you left it.
- An empty round says so in the field, as DiDo's board does: nothing is at
  its entry right now, how many tokens were checked, how many looked solid,
  when the next read is.

### Changed
- Double-tap a bubble opens its scan on the home's field too; a single tap
  shows its card.
- The field keeps its layout when prices refresh: only the words change.
- A let-go token stays a visible dot on a phone's scale.

## [0.4.0] - 2026-12-06

### Added
- The wallet cluster map on the token screen, DiDo's own map: the top holders
  in seconds, then the clusters joining them, the bubbles staying where they
  were. A cluster answer from the last minutes shows at once and refreshes.
  Tap the pane to explore it full screen: pinch, drag, tap a bubble or a
  cluster for its dossier.
- A crash now shows its error on screen instead of closing the app, and the
  last one is shown again at the next start if the app closed before it could
  be shown.

### Fixed
- Pinching the garden field could close the app.

## [0.3.0] - 2026-12-06

### Added
- DiDo's look, 1:1: the water ground (DiDo's light, drawn on the GPU), the
  glass panes, the band with DigitalDon's mark and the search pill with GO.
  Dark only, as DiDo is.
- DiDo's home: TRENDING (the hot list and what the groups called most, live
  prices), the garden field (every token the entry board read, the picks lit,
  sized by liquidity, higher with more room to the sell level, the ring of
  light for the move still ahead; pinch, drag, tap for a card, tap again to
  open) or the board as cards, ★ WATCHING with each token's verdict at the
  live price, and OPENED LATELY.
- The token screen in DiDo's glass: the water takes the token's own colours,
  the band carries its price and market cap, the chart sits in its pane with
  LIVE and the timeframes.
- CoinGecko as the market backbone: when DiDo's backend says its relay is on,
  every market read goes through it, on DiDo Mobile's own Analyst plan
  (dido-backend 0.39.0, the key never on the phone); when it is off, busy or
  past its day's share, the same read goes keyless from the phone.

### Fixed
- A part that fails now shows its error on screen (what stopped, at which
  step, and Try again) instead of a blank or an endless wait; each part of
  the home and the token screen fails on its own.
- The chart's font is loaded when first drawn, never at start.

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
