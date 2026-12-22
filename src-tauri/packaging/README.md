# ProAnima packaging

What a product runs to make its installers, written once for every product: the Windows installer
out of ProAnima Setup, the Linux packages, the macOS disk image. The rules it follows are the area
`installer` of the product standard (`standard.areas.installer` in `tokens/tokens.json`): `inst-source`,
`inst-file`, `inst-linux`, `inst-linux-files`, `inst-mac`, `inst-mac-sign`.

| Command | Makes | Runs on |
|---|---|---|
| `files.mjs` | the files a product keeps in git: the menu entry, the AppStream metainfo, the icons, `Info.plist`, the background of the disk image | any system; Python with Pillow for the background |
| `windows.mjs` | `<Name>-Setup-<version>.exe` from the brand's `setup/` | Windows with Rust |
| `linux.mjs` | `.deb`, `.rpm`, AppImage and `SHA256SUMS.txt` | any system with Docker |
| `macos.mjs` | `<Name>-<version>.dmg` and `.app.tar.gz`, signed and notarized | a Mac; in GitHub Actions through `macos/proanima-apple-sign.yml` |
| `minisign.mjs` | `<file>.sig` for the updater | any system |
| `check.mjs` | nothing: fails when the copy was edited | any system |

Node 20 or newer and no packages of npm. Nothing here is about one product: it says everything about itself
in `packaging.json`, and its name, bundle id, icon and colours come from the brand by `id`
(`catalogue.json`, written by the brand's `scripts/build.mjs`).

## Taking it into a product

The brand's repository is private and products are public, so a product keeps a copy:

```
node scripts/packaging-copy.mjs ../Sketchover/src-tauri/packaging     # from the brand
node src-tauri/packaging/check.mjs                                    # in the product, in its checks
node src-tauri/packaging/files.mjs <packaging.json> --check           # the same
```

`BRAND.json` in the copy holds the brand's version and a hash of every file. The copy is never
edited: `check.mjs` fails, and the next copy refuses to replace it. `--workflow` puts the signing
workflow into `.github/workflows` too; `check.mjs` compares that file as well.

`setup/`, the icons and the font are not in the copy. They are taken from the commit in the
product's pin with `git archive` and `git show`, so the brand's checkout may be on any branch and is
never changed. It is looked for in `--brand`, `PROANIMA_BRAND`, `./proanima-brand`, then next to the
product's main checkout. The pin: `{ "commit": "<40 digits>", "brand": "2.18.0" }`.

## packaging.json

Paths are relative to the file; `~/` is the person's home. An unknown field is an error.

```json
{
  "schema": 1,
  "id": "sketchover",
  "pin": "proanima-setup.json",
  "setup": "setup.toml",
  "version": "../../package.json",
  "year": 2026,
  "repository": "https://github.com/ProAnima/Sketchover",
  "licence": { "id": "Apache-2.0", "files": { "LICENSE": "../../LICENSE", "NOTICE": "../../NOTICE" } },
  "update_key": {
    "public": "../tauri.conf.json#plugins.updater.pubkey",
    "secret": "~/.tauri/sketchover-updater.key",
    "password": "~/.tauri/sketchover-updater.password"
  },
  "windows": {
    "files": { "sketchover.exe": "../target/release/sketchover.exe", "LICENSE.txt": "../../LICENSE" },
    "work": "../target/proanima-setup",
    "out": "../target/release/bundle/setup"
  },
  "linux": {
    "package": "sketchover",
    "categories": ["Utility"],
    "files": { "desktop": "linux/sketchover.desktop", "metainfo": "linux/studio.proanima.sketchover.metainfo.xml", "icons": "../icons" },
    "builder": { "target": "tauri", "rust": "1.100.1" },
    "out": "../target/release/bundle/linux"
  },
  "macos": {
    "category": "public.app-category.productivity",
    "files": { "info": "../Info.plist", "background": "dmg-background.png" },
    "plist": { "LSUIElement": true }
  }
}
```

| Field | Meaning |
|---|---|
| `id` | the product's id in the brand. `catalogue.json` has the products; one of the studio's own tools can only have `windows` |
| `setup` | the manifest of ProAnima Setup. Its `[tagline]` and `[[point]]` are the texts of the Linux files too, so they are written once; all 11 languages are needed |
| `points` | which points (from 1) go into the metainfo, when some are about Windows only |
| `version` | a file with the version: `.json`, `Cargo.toml` or `pubspec.yaml` |
| `homepage` | the product's page; the repository when it is not given |
| `licence` | the SPDX id, and the files that go into `/usr/share/licenses/<package>/` |
| `update_key` | the public key installed copies trust (a file, or a field of a `.json` after `#`), and where the secret one lies on the owner's computer |
| `windows.files` | what is installed: the name in the install folder and the file |
| `windows.work`, `*.out` | build output, in a folder git ignores. `linux.out` is emptied before a build |
| `linux.command`, `desktop_id`, `icon` | the program in `/usr/bin`, the name of the menu entry and of the icon. By default the package's name, `<bundle id>.desktop` and the bundle id. **Tauri** names them itself: `desktop_id` is `<productName>.desktop`, `icon` is the program's name |
| `linux.keywords`, `mime` | search words; types and links the program opens |
| `linux.builder` | below |
| `macos.minimum`, `executable` | for an app put together by hand: `Info.plist` then gets the identifier, the versions and the rest too. Tauri and Flutter write those themselves |
| `macos.plist` | the product's own fields |
| `macos.entitlements` | the main program's entitlements file |
| `macos.resign` | `false`: Xcode has signed the app with a provisioning profile, only notarize it |

## Windows

```
node windows.mjs <packaging.json> [--brand <checkout>] [--sign]
```

Run it after the product's own build. It takes `setup/` of the pinned commit into `work` (once for
a commit), builds it with the manifest, the version and the year, packs the files and checks that
the result starts and says its name and version. `--sign` writes the updater's signature.

- **A change of `setup/` before it is in the brand:** `--setup-source <brand>/setup --out <folder>`.
  Such an installer is for looking at; it is never signed.
- **Authenticode:** no product has a certificate. When there is one, `PROANIMA_SIGN_COMMAND` is a
  JSON list, the signing program and its arguments with `"{file}"` for the file. It is run for every
  `.exe` that is installed and for the installer, before the updater's signature, and Windows is
  asked whether it accepts each.
- A product with several installers or a build of its own around it calls `windowsSetup()` from
  its script; the parameters are described there.

## Linux

```
node files.mjs <packaging.json>              # after a change of texts, icons or the pin
node linux.mjs <packaging.json> [--sign]
node linux.mjs <packaging.json> --shell      # look around in the builder
node linux.mjs <packaging.json> --clean      # remove the product's image and volumes
```

One Dockerfile, `linux/Dockerfile`, with a stage for Tauri and one for Flutter, on Ubuntu 22.04:
packages run on glibc 2.35 and newer. The files git knows, changed and new ones too, are copied into
the container with the modes git keeps (a mounted Windows folder would make every icon and licence
in a package executable), and the repository is mounted read-only; a build can ask git for its
commit. `node_modules`, `target` and the downloads of Linux live in Docker volumes, so they never mix
with this computer's, and the second build is quick.

| `builder` | Meaning |
|---|---|
| `target` | `tauri` or `flutter` |
| `rust` | the toolchain; `rust-toolchain.toml` when it is not given |
| `ppa`, `packages` | what the product needs besides |
| `dir` | the folder with `package.json` and `src-tauri`, the repository's root by default |
| `bundles` | some of `deb`, `rpm`, `appimage`; all by default |
| `commands` | the product's own build instead of `tauri build`. It starts in the repository's root, has `$VERSION`, `$SYSTEM_VERSION`, `$PRODUCT`, `$PACKAGE`, `$COMMAND`, `$APP_ID`, `$ICON` and `$DESKTOP_ID`, and leaves the packages in `$RAW`; Flutter needs it, for it packs nothing itself |
| `volumes` | folders of the repository Linux builds into, for a build of its own |

**Tauri** packs the files itself. Its `tauri.conf.json` names the ones `files.mjs` writes:
`bundle.icon` has every size (`icons/16x16.png` … `icons/512x512.png`), `desktopTemplate` of `deb`
and `rpm` is the menu entry, and the metainfo and the licence are in `files`:

```json
"deb": { "desktopTemplate": "…/sketchover.desktop",
         "files": { "/usr/share/doc/sketchover/copyright": "../NOTICE", "/usr/share/metainfo/<bundle id>.metainfo.xml": "…" } },
"rpm": { "desktopTemplate": "…/sketchover.desktop",
         "files": { "/usr/share/licenses/sketchover/LICENSE": "../LICENSE", "/usr/share/metainfo/<bundle id>.metainfo.xml": "…" } },
"appimage": { "files": { "/usr/share/metainfo/<bundle id>.metainfo.xml": "…" } }
```

After the build `linux/check.sh` looks into every package: the name, the version, the licence, the
maintainer, `desktop-file-validate`, `appstreamcli validate`, every icon, the licence's place, the
modes, the newest glibc symbol. A package that fails is not a result. It does not install or start anything:
that is the product's smoke test.

A pre-release `1.2.0-rc.1` is `1.2.0~rc.1` in the package's version and name: it sorts before `1.2.0`.

## macOS

`files.mjs` draws the background (660×400 and its `@2x`) the way the window of ProAnima Setup looks,
and writes `Info.plist`: the brand's languages, the name, the copyright, the category, then
`macos.plist`. Tauri merges `src-tauri/Info.plist` into its own.

The app is built by the product's workflow without a secret, and
[`macos/proanima-apple-sign.yml`](macos/proanima-apple-sign.yml) signs it in another job, in the
protected environment `apple-release`: its head says how to call it and which secrets it needs. It
runs `macos.mjs`, which runs `macos/sign.sh`:

1. `Info.plist` says the brand's identifier and name, the version and the languages.
2. Every nested library, helper and extension is signed, then the app, with the hardened runtime.
3. Apple notarizes the app; the ticket is stapled to it.
4. `dmgbuild` packs it into the disk image with the brand's window; the image is signed, notarized
   and stapled too.
5. The updater's archive is made from the stapled app. One the build made earlier is of no use.

`node macos.mjs <packaging.json> --app <Name.app> --out dist --unsigned` on a Mac makes the image
without an account, to look at it. macOS blocks an app from such an image for people.

## Not checked

There is no Mac and no Apple account in the studio yet, so nothing of this part has run on the real
tools:

- **signing, notarization, stapling, Gatekeeper's verdict.** `test/macos.test.mjs` runs `sign.sh` with
  stand-ins for `codesign`, `notarytool`, `stapler` and the rest: the order, the refusals, the
  verdict "Invalid";
- **the workflow itself** has never been started: whether the secrets of the environment reach it with
  `secrets: inherit`, the keychain, the rights of the API key;
- **the disk image's window**: that `dmgbuild` puts the icons on the cards of the background, and how
  Finder shows the labels in the light and the dark mode. The picture is checked, the window is not;
- **`Info.plist`** merged by Tauri: the file is valid, the app with it was not started.

The first run on a Mac is the check: `--unsigned` first, then the workflow with a draft release.

Also not run: `PROANIMA_SIGN_COMMAND` with a real certificate, and the Flutter stage with a product.

## Checks

```
node --test "packaging/test/*.test.mjs"
```

The installers are proved by building a product's. On it: Sketchover (`src-tauri/installer/packaging.json`).
