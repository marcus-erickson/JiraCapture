#!/bin/bash
# One-time setup for local builds. Never replace a key on a lookup failure.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
cd "$(dirname "$0")/../.."
name="Jira Quick Capture Local"
config=tauri.macos.conf.json
if [[ -e "$config" ]] && [[ "$(plutil -extract bundle.macOS.signingIdentity raw "$config")" != "$name" ]]; then
  echo "Preserving existing $config. Configure bundle.macOS.signingIdentity manually." >&2
  exit 1
fi
keychain=$(security default-keychain -d user | cut -d '"' -f2)
[[ -f "$keychain" ]] || { echo "No default user keychain" >&2; exit 1; }
if security find-certificate -c "$name" "$keychain" >/dev/null 2>&1; then
  echo "$name already exists in $keychain"
else
  (
    umask 077
    work=$(mktemp -d)
    trap 'rm -f "$work/key" "$work/cert" "$work/identity.p12"; rmdir "$work"' EXIT
    openssl req -new -newkey rsa:3072 -nodes -x509 -sha256 -days 3650 \
      -subj "/CN=$name" -addext 'basicConstraints=critical,CA:FALSE' \
      -addext 'keyUsage=critical,digitalSignature' -addext 'extendedKeyUsage=critical,codeSigning' \
      -keyout "$work/key" -out "$work/cert"
    # The temporary archive is private to this user. Import a non-exportable key.
    ARCHIVE_PASS=$(openssl rand -hex 32)
    export ARCHIVE_PASS
    openssl pkcs12 -export -inkey "$work/key" -in "$work/cert" -name "$name" \
      -out "$work/identity.p12" -passout env:ARCHIVE_PASS
    security import "$work/identity.p12" -k "$keychain" -f pkcs12 -P "$ARCHIVE_PASS" -x -T /usr/bin/codesign
  )
fi
if [[ ! -e "$config" ]]; then
  printf '{"bundle":{"macOS":{"signingIdentity":"%s"}}}\n' "$name" > "$config"
fi
echo "Tauri will sign Mac builds with $name."
