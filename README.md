# DiDo Mobile

The DigitalDon terminal, rebuilt as a native Android app for the Solana
Seeker. Scan any token on any chain DigitalDon supports, read its score, zones
and holders, and trade it from your phone, paying from your Seed Vault in SOL.

Built for the Solana Mobile track of the Long Tail hackathon.

## What is new (built from 1 December 2026)

This app extends DigitalDon, an existing project. Everything in this
repository is new work, started on 5 December 2026:

- The native Android app: every screen, the chart and its gestures, the
  navigation, the home-screen widget, alerts, camera scan and haptics.
- Mobile Wallet Adapter (Seed Vault) connect and signing, WalletConnect for
  EVM wallets on the phone, and linking both to one person.
- Seeker features: the Seeker Genesis Token tier and SKR.
- CoinGecko's on-chain API as the app's market data, including a relay on
  DiDo's backend that keeps the key off the phone (changes in the DigitalDon
  repository, dated and listed in `NEW_WORK.md`).
- dApp Store packaging.

What already existed before 1 December and is reused, not claimed as new:

- DigitalDon's analysis engine (score, zones, trade plan), the same on every
  chain. The app extracts it from DigitalDon's source at build time.
- DiDo's trading backend: Jupiter swaps on Solana, Relay for cross-chain buys
  and sales, and the checks it runs on every transaction.
- DiDo's trade code (`dido/src/trade/`: the trade steps, the backend client,
  sign-in and the check that reads a transaction before the wallet signs).
  The app extracts it at build time and runs it unchanged; the host it runs
  in, the Mobile Wallet Adapter wallet and the trade sheet are new.
- The holder map and DigitalDon's data API.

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

## License

MIT
