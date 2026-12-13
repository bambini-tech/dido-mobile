# Security Policy

## Reporting a vulnerability

**Do not open a public issue for a security problem.**

Use GitHub's private reporting instead:
[**Report a vulnerability**](https://github.com/bambini-tech/dido-mobile/security/advisories/new)
(Security → Advisories → Report a vulnerability). If that is unavailable,
contact the maintainer through the links on [digitaldon.net](https://digitaldon.net).

Please include the phone and Android version, what you did, what happened and
what you expected. A reproduction is worth more than a scanner's name. Expect
a first answer within a few days; DiDo Mobile is a small project without an
on-call rotation.

## How the app is built to be safe

- **No key in the app.** The APK and this repository hold no API key, backend
  secret or signing key. Every keyed read (CoinGecko's Analyst plan, the
  trade quotes) goes through DiDo's backend, which keeps its keys server-side
  and caps what they spend.
- **Your wallet signs, the app never holds a key.** Trades go to your wallet
  app: on a Seeker through Seeker Connect (Solana Mobile's SDK over Mobile
  Wallet Adapter, to the phone's own wallet), through Mobile Wallet Adapter
  (any wallet that speaks it), or to Phantom and Solflare through their own
  encrypted app links (NaCl box, a new key pair for every connection, kept
  in memory only). Before the wallet is asked, DiDo's transaction check
  (`verify.js`, the same module DiDo runs on the web) reads the transaction
  and refuses one that does not match the trade on screen. After a wallet
  signs, the app checks the answer too: the signed transaction must carry
  exactly the message that was checked, signed by the connected key, or
  nothing is sent. The one change taken is the wallet's own guards and
  nothing else (Phantom adds Lighthouse assertions to what it signs), as
  DiDo's own check decides; DiDo's backend checks it again and simulates it
  before sending. A sign-in signature must verify against the connected key.
- **On a Seeker, the wallet's authorization is kept on the phone** by Seeker
  Connect (its own storage), so a later "Connect with Seeker" needs no new
  prompt. It is the wallet's permission to be asked, never a key: every
  signature is still the wallet's own prompt, the account it names is
  checked before each one, nothing connects without a tap, and disconnecting
  forgets it. Mobile Wallet Adapter's and the app links' sessions live in
  memory for one run of the app; WalletConnect keeps its pairing in its own
  storage on the phone, as it does in a browser.
- **Few permissions.** The app asks Android for the network and vibration
  only: no storage, no drawing over other apps, no location, contacts or
  camera.
- **The sign-in session** is a 7-day token for DiDo's own records (trades,
  positions), never a wallet credential. It stays in the app's
  storage, which Android leaves out of backups.
- **The holder map** runs in a WebView that loads only the page bundled with
  the app: no other origin, no new windows, no storage, and any outside link
  opens in the browser instead.
- **One engine, pinned.** The analysis engine, the holder map and DiDo's
  trade modules are extracted from DigitalDon's repository at a pinned
  commit, each with its SHA-256 in `engine.lock`; `npm run check-engine`
  refuses a file that does not match.
- **Signed releases.** Each release's APK (`dido.apk`) is built by CI from
  the release's tag and signed with DiDo's release key, its SHA-256 published
  beside it. In CI the key is an environment secret limited to `main` and
  read by one job that runs no third-party package; the job that installs
  dependencies and builds holds no secret at all
  ([`RELEASING.md`](RELEASING.md)).

## What is in scope

- **Transactions.** Any way to make the app ask your wallet to sign anything
  other than the trade you saw: another token, amount, recipient or program,
  or a transaction that skips the check.
- **Secrets.** A key in the APK, the repository or a log line, or a way to
  make DiDo's backend spend its keyed plans for you beyond its caps.
- **Injected content.** Token names, symbols and logos are chosen by whoever
  launches a token. Any way to make one run script in the holder map, break a
  screen or imitate the app's interface.
- **Wallet privacy.** The app reads a connected wallet's public address.
  Anything that reveals more, or sends the address anywhere it is not needed
  to read that wallet, is in scope.
- **Links into the app** (`dido://`), and any way to open a screen that acts
  without you.
- **Supply chain.** A dependency, build step or workflow that could ship code
  the maintainers did not write.

## Out of scope

- Findings from an automated scanner with no demonstrated impact.
- A rooted phone or one with a compromised wallet app.
- Anything that needs an already compromised GitHub, Railway or CoinGecko
  account.

## DiDo's numbers are not a security boundary

Scores, entry zones, holder groups and trade plans are DiDo's own reading of
market data, not financial advice. Disagreeing with one is not a
vulnerability. Making the app show *forged* data to someone else is.

## Operational notes

- CI runs on every pull request with a read-only token and no secrets: a
  secret scan, a locked install without install scripts, a dependency audit,
  the typecheck and the tests (`.github/workflows/ci.yml`).
- Releases are made by CI from `CHANGELOG.md` when the version changes on
  `main` (`.github/workflows/release.yml`); the only job that writes, and it
  writes only tags and releases.
- The same secret scan runs before every local commit with
  `git config core.hooksPath .githooks`.
- If a key ever leaks: revoke it at its provider first, then set the new one
  on the backend. Removing it from git history does not un-leak it.
- `main` is protected: no force pushes, no deletion, changes through pull
  requests with CI green.
