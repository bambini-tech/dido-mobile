# CLAUDE.md — working agreement for dido-mobile

DiDo Mobile is the native Android app of DiDo, the DigitalDon terminal
(Expo / React Native). It sits beside the DigitalDon monorepo
(`bambini-tech/DigitalDon`), whose `CLAUDE.md` rules apply here wherever they
concern the engine, the holder map, DiDo's brand, DiDo's backend and shared
budgets. `PLAN.md` is the plan; `AGENTS.md` has Expo's own notes.

## The engine and the holder map are extracted, never copied

- `npm run sync-engine` (`tools/sync-engine.mjs`) runs the monorepo's
  `shared/engine/extract.mjs` and `shared/holdermap/extract.mjs` against a
  DigitalDon checkout (`DIGITALDON_DIR`) and writes `src/engine/*.generated.*`.
  Those files are **gitignored**: a committed copy would be a third engine the
  parity gate cannot see.
- `engine.lock` records the monorepo commit, `ENGINE_VERSION` and the sha256
  of each block. The build refuses a generated file that does not match it.
  Moving to a newer engine is: sync, check, commit the new lock.
- DiDo's trade modules (`dido/src/trade/` host, wallet, verify, api, journal,
  settings, terms, flow, position, with `dido-backend/allowlist.json` filled
  in) come out the same way into `src/engine/trade.generated.js`, hashed in
  the lock as `trade`. They run unchanged; `src/trade/` is the app's side of
  their contract (the frozen HOST, the browser globals, the Mobile Wallet
  Adapter wallet, the WalletConnect wallets in `wc.ts`, announced as
  EIP-6963 wallets). Never port or patch them here: a change goes into DiDo,
  then the lock moves. The one rewrite the sync makes is wallet.js's dynamic
  `import()` of WalletConnect, into the factory's `loadModule`.
- `npm test` runs the trade wiring tests (`test/`) against the generated file.
- `src/data/` mirrors DiDo's data pipeline (`dido/src/dido.js`: pair
  resolution, outlier and cross-pool repricing, candles and their fallbacks).
  Its file headers name the DiDo version mirrored. A pipeline change in
  DigitalDon is mirrored here too.

## No secrets in the app

The repository is public and an APK can be unpacked. No API key, no backend
secret, no signing key in code, config or `app.json`. Keyed reads go through
DiDo's backend.

## This repository is the hackathon submission

Decided by the owner, 2026-12-06: this repository is what we hand in to the
hackathon's CoinGecko application. CoinGecko's reviewers judge the work from
it, so every session keeps it ready to review:

- **`main` holds the work.** Each session's branch goes to `main` by a pull
  request with a full description (what and why, versions, changes, how it
  was verified, what needs the owner), so the history explains itself.
  The description is technical: the release, the fixes and changes, how
  they were verified. **Never quote the owner's chat messages in it**
  (owner, 2026-12-07: it reads unprofessional); state the problem and the
  goal in plain words instead.
- **The README is the first thing a reviewer reads.** It says what the app
  is, how CoinGecko's API is its backbone (which reads, the Analyst key on
  DiDo's backend, never on the phone), what is new, and how to install and
  build it. Keep it true after every change: a feature is listed as built
  only once it is in a build; planned work is labelled as planned.
- **Installable without building.** Every release carries its APK as
  `dido.apk` (with `dido.apk.sha256`), built and signed by CI, and the README
  links `releases/latest/download/dido.apk`, which always serves the newest
  (a release becomes the latest only once CI has attached its APK).
  A session's own test build is signed with the development key and does not
  install over a release-signed app: for a phone that has the release build,
  point to the release's `dido.apk` instead of sending a file.
- **Nothing private in it.** The repository is public: no keys, no secrets,
  no signing keys, no owner's personal details, no internal hosts beyond
  DigitalDon's public API.
- **Before the deadline (15 December 2026):** screenshots and a short demo
  in the README, the submission checklist in `PLAN.md` ticked.

## Hackathon rule

Every change is new work. Keep `README.md`'s "What is new" and `NEW_WORK.md`
true: a monorepo change made for the app is listed there with its date.

## Versions and releases

`version` in `app.json` **and** `package.json` (SemVer, the same; a test
checks), and `CHANGELOG.md`, newest on top, `## [X.Y.Z] - YYYY-MM-DD` with
`### Added/Changed/Fixed`. `android.versionCode` goes up by one with every APK
handed out. Merging a new version to `main` makes CI tag `vX.Y.Z` and publish
the release with that section as its notes (`.github/workflows/release.yml`,
`scripts/release-notes.mjs`); never tag by hand. The same workflow builds the
APK from the tag, signs it with the release key, attaches it as `dido.apk`
and only then marks the release the latest, so the README's link never
points at a release without an APK (`RELEASING.md`, `scripts/sign-apk.sh`).
Never attach a hand-built APK once
the release key is set up: it carries another key, and phones refuse to
update from one to the other.

## Repository security (decided 2026-12-07, same standard as ZUUM)

- `npm test` and `node scripts/scan-secrets.mjs` before every push; CI's
  `checks` (`.github/workflows/ci.yml`) must be green to merge. CI on pull
  requests has a read-only token and no secrets. Only the release workflow
  writes, only on `main`, only tags, releases and their APK.
- The release workflow's two secrets (a read-only DigitalDon token, the
  release key) live in the `release` environment, limited to `main`, each in
  a job of its own that runs no dependency: code in a job can read every
  secret that job is given. The job that installs and builds holds none, and
  the signing job takes only the APK whose SHA-256 the build handed over. A
  change to `release.yml` or `scripts/sign-apk.sh` keeps that split.
- The secret scan runs as the pre-commit hook:
  `git config core.hooksPath .githooks`. Fix a finding, never the scan.
- `SECURITY.md` says what the app promises (no key in it, every transaction
  checked before the wallet, the session left out of backups, the WebView
  locked to its bundled page). A change that touches one of those keeps the
  promise or updates the policy in the same pull request.
- `android.allowBackup` stays `false`; `test/repo.test.mjs` holds it.
- Dependabot never bumps an SDK-pinned package (expo, react, react-native,
  native modules, Skia): CI checks JavaScript only and cannot see a native
  mismatch. Those move with an SDK upgrade (`npx expo install --fix`), built
  and tested on a phone. A Dependabot pull request is merged only with CI
  green and nothing native in it.

## Brand

DiDo's: monochrome ink, emphasis by opacity, with DiDo's documented
exceptions only (token ground, mint/coral candles and PnL figures, wallet
logos), plus the one below. Every new style gets a name of its own.

**CoinGecko's mark** (decided 2026-12-09 by the owner: CoinGecko is the
app's data backbone and says so on screen). Where the app shows CoinGecko's
data it credits it with CoinGecko's own mark, in CoinGecko's colours, as
they publish it (`assets/partners/`, from their docs' brand assets):
`DataByCoinGecko` (the gecko and "data by CoinGecko", one tap from their API
page) and `CoinGeckoLogo` (their API logo, on Discover's head), both in
`src/ui/partners.tsx`. It is a partner's mark, like the wallet logos: only in
its own square or strip, never on text, a control or data of ours, and
nothing of the app's takes a hue from it. Use those two components, never a
copy of the image, and only where CoinGecko's data is on screen.
A buy and a sell in a wallet's trades list take the mint and coral on their
side words only ("▲ buy" / "▼ sell"), as DiDo's trades pane does.

**Price changes take the mint and coral too** (decided 2026-12-10 by the
owner, as DiDo on the web tints its moves): every PnL figure and every price
change in the app, through `tintOf` in `src/ui/theme.ts` (the `Change` figure
in `bits.tsx` uses it): the price over Buy and Sell, search, Discover, the
home's capsules and field, the wallet's holdings and PnL. A change that
rounds to 0.0% stays muted with '·'. Only the figure takes the tint: prices,
values, tickers and labels stay ink, and nothing else (a control, a level,
the chrome) takes a hue from it. A new moving figure uses `tintOf`, never a
colour of its own.

## Windows: one layout, the same everywhere

Decided 2026-12-07 by the owner: the full-screen button of the home's
field, the holder map and the chart sits in the same place, the top-right
corner of its window, as on a desktop window. It is a standing design rule,
so the app's choices repeat and read as one clean, premium system.

- A window is a glass card with something you can move inside it: today the
  home's field, the holder map and the chart. Each one that opens full
  screen has `FullButton` (`src/ui/Window.tsx`) in its **top-right corner**,
  `WIN.inset` from the top and the right, `WIN.btn` square. Nothing else
  goes in that corner.
- The window's title row (its name, timeframes, counts) is centred on that
  button's row and stops short of it (`paddingRight: WIN.btn + WIN.inset`
  and a bit).
- Full screen, the same button is in the same corner of the screen, under
  the status bar (`top={insets.top + WIN.inset}`), with its corners pointing
  in, and it closes the view. Android's back closes it too. No "Close" pill
  anywhere else.
- The button is drawn, never a word or an emoji. A new window that goes full
  screen uses `FullButton`; a new kind of corner control is a new decision,
  written here.
- Moving things inside a window follows the chart's grammar where it
  applies: one finger moves, two fingers zoom, a long press reads, a
  double tap resets. In the scrolling token page, one finger up or down
  always scrolls the page; full screen, one finger moves the content any
  way.

## Wallets: any Android phone, Seeker first

Decided 2026-12-07 by the owner, after "Connect wallet" opened Phantom on a
Samsung without connecting: connecting a wallet is easy on every Android
phone, not only on the Solana Seeker.

- Phantom and Solflare are reached by their own documented app links
  (`src/trade/deeplink.ts`), the way they support native apps on every
  phone. Mobile Wallet Adapter (`src/trade/mwa.ts`) is the way to the
  Seeker's Seed Vault and to any other wallet that speaks it.
- One chooser everywhere (`src/ui/WalletChooser.tsx`): on a Seeker (its
  wallet answers `certified` to Seeker Connect), "Connect with Seeker"
  (`src/trade/seeker.ts`) leads, Phantom, Solflare and "Other wallet" under
  it (2026-12-13); elsewhere Phantom and Solflare lead and "Other wallet" is
  Mobile Wallet Adapter.
- Each is a Wallet Standard wallet that DiDo's `wallet.js` finds unchanged,
  so `verify.js` reads every transaction before any wallet is asked.
- Every wallet's answer is checked before it is used (`src/trade/signed.ts`,
  for the app links and Mobile Wallet Adapter alike): the signed transaction
  carries exactly the message that was checked and a valid signature by the
  connected key; a sign-in signature verifies against that key. The one
  exception (0.18.1, following DiDo's decision of 2026-12-09, dido 0.103.1):
  the same message with nothing but the wallet's own guards added (Phantom's
  Lighthouse assertions), as DiDo's own `VERIFY.guardedOnly` decides, handed
  in by `src/trade/index.ts`; DiDo's trade code and backend check it again.
  Never relax these checks further to make a wallet work.
- The link key pair and the wallet's session live in memory for this run
  only. Never write them to storage.
- `test/deeplink.test.mjs` plays the wallet's side of the protocol; a change
  to the protocol code keeps it green.
