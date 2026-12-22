# Runs in the builder after the product's build (linux.mjs pipes it in): takes the packages from
# $RAW, gives them their names, checks what is inside and puts them into /out. Rules: inst-linux,
# inst-linux-files. It installs nothing and starts nothing: that is the product's smoke test.
problems=0
problem() { echo "  problem: $*" >&2; problems=$((problems + 1)); }
expect() { [ "$2" = "$3" ] || problem "$1 is \"$2\", not \"$3\""; }

# The files of a package, as they lie on a system: $1 the folder they were taken out into.
check_tree() {
  local tree=$1 kind=$2 desktop="$1/usr/share/applications/$DESKTOP_ID" meta="$1/usr/share/metainfo/$APP_ID.metainfo.xml" size file want
  if [ -f "$desktop" ]; then
    # Hints are advice about categories; warnings and errors are not taken.
    desktop-file-validate --no-hints "$desktop" || problem "$kind: $DESKTOP_ID is not valid"
    expect "$kind: Icon" "$(sed -n 's/^Icon=//p' "$desktop")" "$ICON"
    [ "$(grep -c '^Comment\[' "$desktop")" -ge 10 ] || problem "$kind: $DESKTOP_ID has no translations"
  else
    problem "$kind: no usr/share/applications/$DESKTOP_ID (there: $(ls "$1/usr/share/applications" 2> /dev/null | tr '\n' ' '))"
  fi
  if [ -f "$meta" ]; then
    appstreamcli validate --no-net "$meta" || problem "$kind: the metainfo is not valid"
  else
    problem "$kind: no usr/share/metainfo/$APP_ID.metainfo.xml"
  fi
  for size in $ICON_SIZES; do
    file="$1/usr/share/icons/hicolor/${size}x${size}/apps/$ICON.png"
    want="PNG image data, $size x $size,"
    [ -f "$file" ] && file -b "$file" | grep -q "^$want" || problem "$kind: no icon of $size px (usr/share/icons/hicolor/${size}x${size}/apps/$ICON.png)"
  done
  file=$(find "$tree/usr/share" -type f -perm /111 -print -quit)
  [ -z "$file" ] || problem "$kind: ${file#"$tree"/} has the executable bit"
  [ -x "$tree/usr/bin/$COMMAND" ] || problem "$kind: no usr/bin/$COMMAND"
  # A symbol of a newer glibc than the builder's would keep the program from starting on the
  # systems it promises (glibc 2.35).
  local newest
  newest=$(find "$tree" -type f -exec sh -c 'head -c 4 "$1" | grep -q ELF' _ {} \; -print0 | xargs -0 -r objdump -T 2> /dev/null | grep -o 'GLIBC_2\.[0-9]*' | sort -uV | tail -1)
  [ -n "$newest" ] && [ "$(printf '%s\nGLIBC_2.35\n' "$newest" | sort -V | tail -1)" = GLIBC_2.35 ] || problem "$kind: needs ${newest:-an unknown glibc}, the oldest supported system has 2.35"
}

one() { # the single file with this ending in $RAW
  local found
  found=$(find "$RAW" -maxdepth 1 -type f -name "*.$1")
  [ "$(printf '%s\n' "$found" | grep -c .)" = 1 ] || { echo "expected one .$1 in \$RAW, found: ${found:-none}" >&2; exit 1; }
  printf '%s' "$found"
}

for kind in $BUNDLES; do
  tree=$(mktemp -d)
  case $kind in
    deb)
      from=$(one deb) name=$DEB
      expect 'deb: Package' "$(dpkg-deb -f "$from" Package)" "$PACKAGE"
      expect 'deb: Version' "$(dpkg-deb -f "$from" Version)" "$SYSTEM_VERSION"
      expect 'deb: Architecture' "$(dpkg-deb -f "$from" Architecture)" amd64
      dpkg-deb -f "$from" Maintainer | grep -q "^$PUBLISHER" || problem "deb: Maintainer is \"$(dpkg-deb -f "$from" Maintainer)\", not $PUBLISHER"
      [ -n "$(dpkg-deb -f "$from" Depends)" ] || problem 'deb: no Depends'
      dpkg-deb -x "$from" "$tree"
      check_tree "$tree" deb
      [ -s "$tree/usr/share/doc/$PACKAGE/copyright" ] || problem "deb: no usr/share/doc/$PACKAGE/copyright"
      ;;
    rpm)
      from=$(one rpm) name=$RPM
      expect 'rpm: Name' "$(rpm -qp --qf '%{NAME}' "$from" 2> /dev/null)" "$PACKAGE"
      expect 'rpm: Version' "$(rpm -qp --qf '%{VERSION}' "$from" 2> /dev/null)" "$SYSTEM_VERSION"
      expect 'rpm: License' "$(rpm -qp --qf '%{LICENSE}' "$from" 2> /dev/null)" "$LICENCE"
      # rpm2cpio returns 1 for a package of Tauri's though it takes everything out: cpio decides.
      rpm2cpio "$from" > "$tree.cpio" || true
      (cd "$tree" && cpio -idm --quiet < "$tree.cpio")
      rm "$tree.cpio"
      check_tree "$tree" rpm
      for file in $LICENCES; do [ -s "$tree/usr/share/licenses/$PACKAGE/$file" ] || problem "rpm: no usr/share/licenses/$PACKAGE/$file"; done
      ;;
    appimage)
      from=$(one AppImage) name=$APPIMAGE
      chmod +x "$from"
      (cd "$tree" && "$from" --appimage-extract > /dev/null)
      check_tree "$tree/squashfs-root" AppImage
      ;;
  esac
  install -m 644 "$from" "/out/$name"
  [ "$kind" != appimage ] || chmod 755 "/out/$name"
  rm -rf "$tree"
done
[ "$problems" = 0 ] || { echo "$problems problems in the packages" >&2; exit 1; }
cd /out
sha256sum -- *.deb *.rpm *.AppImage 2> /dev/null > SHA256SUMS.txt || true
cat SHA256SUMS.txt
