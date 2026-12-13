# Releasing DiDo Mobile

Every release on GitHub carries the APK as **`dido.apk`**, so one link always
downloads the newest one:

**https://github.com/bambini-tech/dido-mobile/releases/latest/download/dido.apk**

## How a release happens

1. A pull request bumps the version (`version` and `android.versionCode` in
   `app.json`, `version` in `package.json` and `package-lock.json`) and adds
   that version's section to `CHANGELOG.md`. It is merged to `main`.
2. `.github/workflows/release.yml` runs four jobs, each holding only what it
   needs (code running in a job can read every secret the job is given, so no
   secret shares a job with a dependency):
   - **release** tags `vX.Y.Z` and publishes the GitHub release, with the
     changelog section as its notes. It is not marked the latest release
     yet: the link above serves the latest release's `dido.apk`, so it keeps
     serving the previous APK while this one builds (about 25 minutes).
   - **engine** checks out DigitalDon at the commit `engine.lock` pins, with
     a read-only token, and takes the engine, the holder map and DiDo's trade
     modules out of it (`tools/sync-engine.mjs`, checked against
     `engine.lock`). It runs Node's built-ins and the two repositories' own
     scripts only: no npm package, no Gradle.
   - **apk** holds no secret. It checks those files against `engine.lock`
     again, installs with `npm ci --ignore-scripts`, runs the tests, and
     builds the APK from the release's tag (`expo prebuild`, Gradle
     `assembleRelease`, arm64-v8a). When a download fails during the build
     (a plugin or library server answering late), Gradle tries again by
     itself, up to three times, a minute and then two apart; a compile error
     fails at once.
   - **sign** holds the release key and runs nothing from npm or Gradle. It
     takes exactly the APK the build made (its SHA-256 is handed over and
     checked), signs it (`scripts/sign-apk.sh`: it must be DiDo at that
     version, with one signer, and the release certificate when one is
     pinned) and attaches `dido.apk` and `dido.apk.sha256` to the release.
     Only then does it mark the release the latest, which moves the link to
     it. The run's summary shows the version, the APK's SHA-256 and the
     certificate.
3. Running the workflow by hand on `main` (Actions, release, Run workflow)
   builds the current version's APK again and replaces its `dido.apk`.

Until the secrets below exist, the **engine** and **sign** jobs stop with a
note, and the release stands without an APK and is not marked the latest:
the link keeps serving the last APK attached.

## One-time setup (the owner)

### 1. The release key

Create it once, on your own computer, and keep it for good: Android installs
an update only when it is signed with the same key as the installed app, and
the Solana dApp Store expects every update of a listed app signed with the
same key too. Lose it and the app can never be updated in place again.

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore dido-release.p12 \
  -alias dido -keyalg RSA -keysize 4096 -validity 10950 \
  -dname "CN=DiDo Mobile, O=DigitalDon"
```

`keytool` asks for a password, once for the keystore and the key (PKCS12
uses one). Keep `dido-release.p12` and its password in two safe places, such
as a password manager and an offline copy. Never put either into this
repository: the secret scan refuses a tracked `.p12`.

The certificate's SHA-256 fingerprint is public and safe to share:

```bash
keytool -list -v -keystore dido-release.p12 -alias dido | grep 'SHA256:'
```

### 2. A read-only token for DigitalDon

The build needs the engine from the DigitalDon repository, which is private.
On GitHub: Settings, Developer settings, Personal access tokens,
Fine-grained tokens, Generate new token:

- Resource owner: `bambini-tech`
- Repository access: Only select repositories, `bambini-tech/DigitalDon`
- Permissions: Repository, Contents: **Read-only** (nothing else)

### 3. The `release` environment

In this repository: Settings, Environments, New environment, named
`release`:

- **Deployment branches and tags:** Selected branches and tags, `main` only.
- **Environment secrets** (here, not as repository secrets, so that only the
  two jobs that name the environment can read them):

  | Secret | Value |
  | --- | --- |
  | `DIGITALDON_READ_TOKEN` | the token from step 2 |
  | `ANDROID_KEYSTORE_B64` | `base64 -w0 dido-release.p12` (macOS: `base64 -i dido-release.p12`) |
  | `ANDROID_KEYSTORE_PASSWORD` | the keystore's password |
  | `ANDROID_KEY_ALIAS` | `dido` |
  | `ANDROID_KEY_PASSWORD` | only for a JKS keystore whose key has its own password |

- **Environment variable** (optional, public): `ANDROID_CERT_SHA256`, the
  fingerprint from step 1. The signing job then refuses any other key, so a
  wrong secret can never sign a release.
- **Required reviewers** (optional): every release then waits for your
  approval, twice (the engine and the signing job).

### 4. The first signed APK

Actions, release, Run workflow, on `main`. It builds the current version's
APK from its tag, signs it and attaches it. From then on, every version
merged to `main` gets its signed `dido.apk` by itself.

## Installing over an older build

Builds handed out before the release key existed (0.18.1 and earlier) were
signed with a development key. Android refuses to update an app signed with
another key, so uninstall such a build once before installing a
release-signed one.

## Checking a download

```bash
sha256sum -c dido.apk.sha256
apksigner verify --print-certs dido.apk
```

The first line checks the file against the hash published beside it; the
second shows the certificate, which must be DiDo's release certificate (the
fingerprint in the release run's summary).
