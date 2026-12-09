# Changelog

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
