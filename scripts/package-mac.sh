#!/bin/bash
# Build an explicitly unnotarized universal preview on a Mac.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/.tools:$PWD/.tools/dmg-env/bin:$PATH"
version=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml)
name="JiraQuickCapture-$version-mac-universal-preview.1.dmg"
grep -Fq "$name.sha256" docs/mac.html || { echo "Update the Mac setup guide for this version"; exit 1; }
stage=target/mac-stage
mkdir -p "$stage/Licenses" dist
if [[ "${1:-}" != "--package-only" ]]; then
  node --test tests/*.test.cjs
  cargo test --locked
  # The Tauri CLI reformats dependency declarations. Preserve the source manifest.
  original=$(mktemp "$PWD/target/Cargo.toml.XXXXXX")
  cp Cargo.toml "$original"
  trap 'cp "$original" Cargo.toml' EXIT
  cargo tauri build --target universal-apple-darwin --bundles app -- --locked
  mv "$original" Cargo.toml
  trap - EXIT
fi
app='Jira Quick Capture.app'
source_app="target/universal-apple-darwin/release/bundle/macos/$app"
bundle="$stage/$app"
if [[ -e "$bundle" ]]; then mv "$bundle" "$(mktemp -d target/previous.XXXXXX)/$app"; fi
ditto "$source_app" "$bundle"
# Screen recording APIs and the WebKit editor require a recent macOS release.
/usr/libexec/PlistBuddy -c 'Set :LSMinimumSystemVersion 13.0' "$bundle/Contents/Info.plist"
cp LICENSE THIRD_PARTY_NOTICES.md "$stage/Licenses/"
cp docs/mac.html "$stage/Start Here.html"
python3 scripts/mac/notices.py
ditto "$stage/Licenses" "$bundle/Contents/Resources/Licenses"
# Adding licenses changes the seal. Keep the same identity as the Tauri build.
identity=${APPLE_SIGNING_IDENTITY:-}
if [[ -z "$identity" && -f tauri.macos.conf.json ]]; then
  identity=$(plutil -extract bundle.macOS.signingIdentity raw tauri.macos.conf.json)
  [[ -n "$identity" ]] || exit 1
fi
codesign --force --sign "${identity:--}" --preserve-metadata=flags,entitlements "$bundle"
codesign --verify --strict --all-architectures --verbose "$bundle"
archs=$(lipo -archs "$bundle/Contents/MacOS/jira-quick-capture")
[[ "$archs" == "x86_64 arm64" || "$archs" == "arm64 x86_64" ]] || exit 1
swift -module-cache-path "$PWD/target/icon-module-cache" scripts/mac/background.swift
sips -z 442 640 -s dpiWidth 72 -s dpiHeight 72 "$stage/background.png" >/dev/null
dmgbuild -s scripts/mac/layout.py "Jira Quick Capture" "dist/$name"
hdiutil verify "dist/$name"
volume=$(mktemp -d "$PWD/target/mac-volume.XXXXXX")
hdiutil attach -readonly -nobrowse -mountpoint "$volume" "dist/$name"
trap 'hdiutil detach "$volume"' EXIT
test "$(readlink "$volume/Applications")" = /Applications
cmp docs/mac.html "$volume/Start Here.html"
cmp "$volume/Licenses/Mac dependencies.txt" "$stage/Licenses/Mac dependencies.txt"
codesign --verify --all-architectures --strict --verbose=2 "$volume/$app"
cmp "$volume/$app/Contents/MacOS/jira-quick-capture" "$bundle/Contents/MacOS/jira-quick-capture"
lipo -archs "$volume/$app/Contents/MacOS/jira-quick-capture"
find "$volume/$app" -type f
python3 -c 'import sys,ds_store; f=ds_store.DSStore.open(sys.argv[1],"r"); print([(x.filename,x.value) for x in f if x.code==b"Iloc"])' "$volume/.DS_Store"
hdiutil detach "$volume"
trap - EXIT
cd dist
shasum -a 256 "$name" > "$name.sha256"
shasum -a 256 -c "$name.sha256"
