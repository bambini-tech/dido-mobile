#!/usr/bin/env bash
# Signs a built APK with the project's release key: the release workflow's
# `sign` job (.github/workflows/release.yml, RELEASING.md). The key comes from
# the environment, never from a file in this repository:
#
#   KS_B64       the keystore (PKCS12 or JKS), base64
#   KS_PASS      its password
#   KEY_ALIAS    the key's alias in it
#   KEY_PASS     the key's own password (optional: the keystore's)
#   CERT_SHA256  optional: the release certificate's SHA-256; the signed APK
#                must carry exactly that certificate
#
#   bash scripts/sign-apk.sh <built.apk> <out.apk> <version>
#
# Writes <out.apk> and <out.apk>.sha256, only once every check below has
# passed, and prints a short summary (markdown). It needs the Android SDK's
# build-tools (aapt2, apksigner) and a JDK. No pipe here ends early (a
# `| head` kills its writer, and pipefail then stops the script without a
# word).
set -euo pipefail
IN="${1:?built APK}"; OUT="${2:?signed APK}"; V="${3:?version}"
: "${KS_B64:?no keystore}" "${KS_PASS:?no keystore password}" "${KEY_ALIAS:?no key alias}"

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$SDK" ] && [ -d "$SDK/build-tools" ] || { echo "sign-apk: no Android SDK (ANDROID_HOME)" >&2; exit 1; }
BT="$SDK/build-tools/$(ls "$SDK/build-tools" | sort -V | tail -n 1)"
[ -x "$BT/apksigner" ] && [ -x "$BT/aapt2" ] || { echo "sign-apk: no apksigner or aapt2 in $BT" >&2; exit 1; }

# The APK is DiDo, at the version being released.
badging="$("$BT/aapt2" dump badging "$IN" | sed -n '1p')"
case "$badging" in
  *"name='net.digitaldon.dido'"*"versionName='$V'"*) ;;
  *) echo "sign-apk: not DiDo $V: $badging" >&2; exit 1 ;;
esac

# The key and the signed APK stay in a private folder until the checks pass.
WORK="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/sign-apk.XXXXXX")"
trap '[ -n "${WORK:-}" ] && rm -rf -- "$WORK"' EXIT
KS="$WORK/release.keystore"
printf '%s' "$KS_B64" | base64 -d > "$KS"
export KS_PASS
KEY_PASS="${KEY_PASS:-$KS_PASS}"
export KEY_PASS
# apksigner replaces what signed the build (the template's debug key).
"$BT/apksigner" sign --ks "$KS" --ks-pass env:KS_PASS --ks-key-alias "$KEY_ALIAS" --key-pass env:KEY_PASS --out "$WORK/signed.apk" "$IN"
rm -f "$KS"

# One signer, one certificate across every signature scheme, and (when
# given) the release certificate.
certs="$("$BT/apksigner" verify --verbose --print-certs "$WORK/signed.apk")"
grep -qx 'Number of signers: 1' <<< "$certs" || { echo "sign-apk: expected exactly one signer" >&2; exit 1; }
digest="$(sed -n 's/^.*[Ss]igner.*certificate SHA-256 digest: \([0-9a-f]\{64\}\)$/\1/p' <<< "$certs" | sort -u)"
dn="$(sed -n 's/^.*[Ss]igner.*certificate DN: //p' <<< "$certs" | sort -u)"
[ -n "$digest" ] && [ "$(wc -l <<< "$digest")" = 1 ] || { echo "sign-apk: expected one certificate, found: ${digest:-none}" >&2; exit 1; }
if [ -n "${CERT_SHA256:-}" ]; then
  want="$(printf '%s' "$CERT_SHA256" | tr -d ': ' | tr 'A-F' 'a-f')"
  [ "$digest" = "$want" ] || { echo "sign-apk: signed by $digest, not the release certificate $want" >&2; exit 1; }
fi
schemes="$(sed -n 's/^Verified using \(v[0-9.]*\) scheme.*: true$/\1/p' <<< "$certs" | paste -sd ' ' -)"

mv "$WORK/signed.apk" "$OUT"
sum="$(sha256sum "$OUT" | cut -d ' ' -f 1)"
printf '%s  %s\n' "$sum" "$(basename "$OUT")" > "$OUT.sha256"

printf '### DiDo %s\n\n' "$V"
printf -- '- `%s`, SHA-256 `%s`\n' "$(basename "$OUT")" "$sum"
printf -- '- Signed by `%s`, certificate SHA-256 `%s`\n' "$dn" "$digest"
printf -- '- Signature schemes: %s\n' "${schemes:-none}"
