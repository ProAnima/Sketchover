#!/bin/bash
# Signs an app with Developer ID, has Apple notarize it, puts it into a disk image and does the same
# with the image. macos.mjs runs it and sets everything below; it never prints a secret.
#   APP            the built .app; it is changed in place
#   OUT            the folder for the disk image and the archive of the updater
#   VOLUME, FILE   the product's name, and the same for a file name (Signal Lab, Signal-Lab)
#   VERSION, APP_ID, LANGUAGES   what the app's Info.plist must say
#   DMG_SETTINGS   the window of the disk image, for dmgbuild
#   UNSIGNED=1     only the image and the checks of Info.plist: a trial without an Apple account
#   RESIGN=0       the app is signed already (Xcode, with a provisioning profile): notarize it only
#   ENTITLEMENTS   the main program's, or empty
#   TEAM, KEYCHAIN, ASC_KEY_FILE, ASC_KEY_ID, ASC_ISSUER_ID   the account
# Written for the bash 3.2 of macOS.
set -euo pipefail

plist() { plutil -extract "$1" raw -o - "$APP/Contents/Info.plist"; }
same() { [ "$2" = "$3" ] || { echo "Info.plist: $1 is \"$2\", not \"$3\"" >&2; exit 1; }; }
same CFBundleIdentifier "$(plist CFBundleIdentifier)" "$APP_ID"
same CFBundleShortVersionString "$(plist CFBundleShortVersionString)" "$VERSION"
same CFBundleName "$(plist CFBundleName)" "$VOLUME"
# `raw` of an array is the number of its items.
same 'CFBundleLocalizations (how many)' "$(plist CFBundleLocalizations)" "$LANGUAGES"
echo "$APP: $(lipo -archs "$APP/Contents/MacOS/$(plist CFBundleExecutable)")"

sign() { codesign --force --sign "$IDENTITY" --keychain "$KEYCHAIN" --timestamp "$@"; }

# Apple's verdict, not notarytool's exit code; its log when the verdict is not "Accepted".
notarize() {
  local out id status
  out=$(xcrun notarytool submit "$1" --key "$ASC_KEY_FILE" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID" --wait --timeout 60m --output-format json)
  id=$(printf '%s' "$out" | plutil -extract id raw -o - -)
  status=$(printf '%s' "$out" | plutil -extract status raw -o - -)
  [ "$status" = Accepted ] && return
  echo "notarization of $1: $status" >&2
  xcrun notarytool log "$id" --key "$ASC_KEY_FILE" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID" >&2 || true
  exit 1
}

if [ -z "${UNSIGNED:-}" ]; then
  IDENTITY=$(security find-identity -v -p codesigning "$KEYCHAIN" | sed -n 's/.*"\(Developer ID Application: .*('"$TEAM"')\)".*/\1/p' | head -1)
  [ -n "$IDENTITY" ] || { echo "the keychain has no Developer ID Application certificate of team $TEAM" >&2; exit 1; }

  if [ "${RESIGN:-1}" = 1 ]; then
    # From the inside out: a signature covers what is inside it, so the app comes last. codesign
    # --deep would give every part the main program's entitlements; each keeps its own instead.
    main=$(plist CFBundleExecutable)
    find "$APP/Contents" -depth \( -type d \( -name '*.framework' -o -name '*.xpc' -o -name '*.appex' -o -name '*.app' -o -name '*.bundle' -o -name '*.systemextension' \) -o -type f \( -name '*.dylib' -o -name '*.so' -o -perm -u+x \) \) -print0 |
      while IFS= read -r -d '' part; do
        [ "$part" != "$APP/Contents/MacOS/$main" ] || continue
        # A script with the executable bit is no code of its own.
        [ -d "$part" ] || file -b "$part" | grep -q Mach-O || continue
        if codesign --display "$part" 2> /dev/null; then
          sign --options runtime --preserve-metadata=entitlements "$part"
        else
          sign --options runtime "$part"
        fi
      done
    sign --options runtime ${ENTITLEMENTS:+--entitlements "$ENTITLEMENTS"} "$APP"
  fi
  codesign --verify --deep --strict --verbose=2 "$APP"
  codesign --display --verbose=2 "$APP" 2>&1 | grep -qx "TeamIdentifier=$TEAM" || { echo "$APP is not signed by team $TEAM" >&2; exit 1; }

  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  ditto -c -k --keepParent "$APP" "$work/app.zip"
  notarize "$work/app.zip"
  # The ticket goes into the app: it opens without a network too.
  xcrun stapler staple "$APP"
  spctl --assess --type execute --verbose=2 "$APP"
fi

mkdir -p "$OUT"
dmg="$OUT/$FILE-$VERSION.dmg"
rm -f "$dmg"
python3 -I -m dmgbuild -s "$DMG_SETTINGS" "$VOLUME" "$dmg"
if [ -z "${UNSIGNED:-}" ]; then
  sign "$dmg"
  notarize "$dmg"
  xcrun stapler staple "$dmg"
  spctl --assess --type open --context context:primary-signature --verbose=2 "$dmg"
fi

# What the updater downloads: the app after stapling, so an archive the build made is of no use.
COPYFILE_DISABLE=1 tar -czf "$OUT/$FILE-$VERSION.app.tar.gz" -C "$(dirname "$APP")" "$(basename "$APP")"
(cd "$OUT" && shasum -a 256 "$FILE-$VERSION.dmg" "$FILE-$VERSION.app.tar.gz" | tee SHA256SUMS.txt)
