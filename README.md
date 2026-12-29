<p align="center">
  <img src="src-tauri/icons/256x256.png" width="128" height="128" alt="Sketchover icon — draw on screen app">
</p>

<h1 align="center">Sketchover</h1>

<p align="center"><b>Draw on your screen during calls</b> — brush, highlighter, arrows, Markdown text blocks, region screenshots, a laser pointer and a whiteboard.<br>A free, open-source screen annotation tool for Windows, macOS and Linux.</p>

<p align="center">
  <a href="https://github.com/ProAnima/Sketchover/releases/latest"><img src="https://img.shields.io/github/v/release/ProAnima/Sketchover?label=download&color=6D28D9" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-blue" alt="License: Apache 2.0"></a>
  <img src="https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey" alt="Windows, macOS, Linux">
  <a href="https://github.com/ProAnima/Sketchover/actions/workflows/ci.yml"><img src="https://github.com/ProAnima/Sketchover/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

<p align="center">
  <a href="https://www.producthunt.com/products/sketchover?embed=true&amp;utm_source=badge-featured&amp;utm_medium=badge&amp;utm_campaign=badge-sketchover" target="_blank" rel="noopener noreferrer"><img alt="Sketchover - Draw on your screen during calls and presentations | Product Hunt" width="250" height="54" src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1276074&amp;theme=dark&amp;t=1791702358557"></a>
</p>

<p align="center"><b>English</b> · <a href="README.ru.md">Русский</a></p>

Sketchover puts a transparent canvas over every window. Press one hotkey on a Zoom, Google Meet, Microsoft Teams or Discord call, share your whole screen, and draw right on top of whatever you are showing — code, a design, a spreadsheet, a website. Hold `Alt` and your mouse goes back to the apps underneath, so you can click and scroll without losing your drawing.

## Features

- **Draw on top of any app**: brush, highlighter, line, arrow, rectangle, ellipse, text and a fading laser pointer.
- **Fading ink**: press `F` and everything you draw fades away by itself after a couple of seconds — point things out without cleaning up.
- **Whiteboard**: `W` puts a white board over the screen, `K` a dark one; press again to bring the screen back.
- **Click-through**: hold `Alt` to click and scroll the windows below; double-tap `Alt` (`⌘` on macOS) to stay in click-through mode. The drawing stays, semi-transparent.
- **Text blocks with Markdown**: headings, bullet and numbered lists (they continue on `Enter`), **bold**, *italic*, `code`, ~~strikethrough~~.
- **Arrows that stick**: arrows attach to text blocks and screenshots and follow them when you move them.
- **Region screenshots**: press `S`, select part of the screen, and it lands on the canvas — move it, resize it, rotate it.
- **Paste into the chat**: `Ctrl+Shift+C` copies your drawing as an image — paste it into Zoom, Teams, Slack or Telegram.
- **Save and keep editing**: `Ctrl+S` saves a PNG that opens anywhere and still contains the editable canvas — open it later with `Ctrl+O`.
- **Keyboard first, layout independent**: `1`…`0` pick tools, `Alt+1…8` colors, `Shift+1…3` stroke width, `F1` shows a cheat sheet — and every canvas key can be changed in Settings.
- **Always ready, never in the way**: starts with your system and waits in the tray; a global hotkey (`` Alt+` ``, configurable) opens it on the monitor under your cursor.
- **Small and private**: a 9 MB download on Windows, no account; only an anonymous update check leaves your computer, plus anonymous usage statistics if you agree to them.
- **11 languages**, the ProAnima set: Русский, English, Deutsch, Français, Español, Português (Brasil), 简体中文, 日本語, 한국어, हिन्दी, العربية. The system language by default, English when the system language is not in the set.
- **Updates itself**, signed releases, from the stable channel or, if you choose it in Settings, the beta channel.

## Download

Get the installer for your system from the [latest release](https://github.com/ProAnima/Sketchover/releases/latest).


| System | File | Install |
|---|---|---|
| Windows 10/11 | `Sketchover-Setup-X.Y.Z.exe` | Run it and click Install. No admin rights needed. It installs for you alone, in all 11 languages; run it again to update, and remove Sketchover from Settings, Apps. |
| macOS 11+ (Intel and Apple Silicon) | `Sketchover_X.Y.Z_universal.dmg` | Open it and drag Sketchover to Applications. |
| Linux (Ubuntu 22.04+, Debian 12+, Fedora 36+) | `Sketchover_X.Y.Z_amd64.AppImage` | `chmod +x` it and run. |
| Ubuntu, Debian, Mint | `Sketchover_X.Y.Z_amd64.deb` | Double-click, or `sudo apt install ./Sketchover_*.deb`. |
| Fedora, openSUSE | `Sketchover-X.Y.Z-1.x86_64.rpm` | Double-click, or `sudo dnf install ./Sketchover-*.rpm`. |

Sketchover opens the canvas right after install — press `` Alt+` `` (the key left of `1`) any time to bring it back. It then lives in the tray (the menu bar on macOS) and starts with your system, so it is always one hotkey away. Turn off “Start with the system” in Settings if you prefer; closing the canvas only hides it — quit from the tray or Settings.

On the first launch a short tour stops at each part of the toolbar — tools, color and width, drawing and click-through, undo, fading ink and the board, screenshots and files, hiding the canvas — and explains it with your current keys. Skip it any time; take it again from Settings → *Take the tour*.

Hover over any toolbar button to see its name and key. Drag the toolbar by the grip on its left edge to move it out of the way; double-click the grip to put it back.

**First launch.** The installers are not yet signed with a paid developer certificate:
- Windows may show “Windows protected your PC” → More info → Run anyway.
- macOS may say the developer cannot be verified → right-click Sketchover in Finder → Open → Open. For screenshots, macOS asks once for Screen Recording permission.

## Shortcuts

| Action | Keys |
|---|---|
| Show the canvas / drawing ⇄ click-through | `` Alt+` `` (global, configurable) |
| Drawing ⇄ click-through, show / hide the canvas | optional global hotkeys — set them in Settings → **Keyboard shortcuts** |
| Mouse to the windows below while held | hold `Alt` (`⌥` on macOS; Windows and macOS; the key is chosen in Settings) |
| Click-through on / off | double-tap `Alt` on Windows, `⌘` on macOS (the key is chosen in Settings); `Esc`, the mode button or the global hotkey |
| Tools | `1` select, `2` brush, `M` highlighter, `3` line, `4` arrow, `5` rectangle, `6` ellipse, `7` text block, `8` text, `9` laser, `0` eraser |
| Region screenshot | `S` |
| Fading ink on / off | `F` |
| White / dark board on / off | `W` / `K` (or `Esc`) |
| Step back | `Esc`: deselect, then remove the board, then click-through |
| Color / stroke width | `Alt+1…8` / `Shift+1…3` |
| Undo / redo | `Ctrl+Z` / `Ctrl+Y` |
| Copy the drawing as an image | `Ctrl+Shift+C` |
| Save / open (PNG with the editable canvas inside) | `Ctrl+S` / `Ctrl+O` |
| Delete selected / clear all | `Delete` / `Shift+Delete` (`Ctrl+Z` brings it back) |
| Edit a text block | double-click it with any tool |
| Cheat sheet | `F1` |
| Settings | `Ctrl+,` (`⌘,` on macOS) or ⚙ on the toolbar |

These are the defaults; every one of them can be changed in Settings (⚙) → **Keyboard shortcuts**, and Sketchover remembers your choice:

- **Global hotkeys** work in any app: *Show the canvas / switch mode* (`` Alt+` ``), plus two optional ones without a key by default — *Drawing ⇄ click-through* and *Show / hide the canvas*. They need a modifier and at most three keys. If another program already holds a combination, Sketchover keeps it, marks it in orange and keeps working.
- **Hold and double tap**: the key you hold to use the windows below, and the key you double-tap to switch click-through — `Alt`, `Ctrl`, `Shift`, `⌘` (macOS) or off. On macOS the double tap is `⌘` by default, because double `⌥` already opens other apps (Claude's quick entry, for one).
- **Canvas keys**: click a key and press the new one (`Esc` cancels). A key already in use moves to the new action, and Sketchover tells you where it was taken from; a combination used by a global hotkey cannot be given to a canvas key. ↺ brings one key back, ✕ removes an optional global hotkey, *Reset all keys* brings everything back. *Reset settings* under Advanced asks first, then brings every setting back to its default, except your statistics answer, and clears the canvas.

Keys follow the physical key, so they work on any keyboard layout; on macOS, `Ctrl` in the table means `⌘`.

Viewers see your drawing when you share the **entire screen**, not a single window.

## Why Sketchover

If you are looking for an **Epic Pen, ZoomIt, gInk, ppInk or Presentify alternative** for Windows, macOS and Linux, Sketchover is built for live calls and screen sharing: you can explain with arrows and text blocks, grab a piece of the screen as a screenshot and point at it, and keep working in the apps underneath without closing the overlay.

## FAQ

**Can other people on the call see what I draw?** Yes, when you share your entire screen. If you share a single window, the overlay is not part of it.

**Does it work with Zoom, Google Meet, Teams, Discord, Slack huddles?** Yes — Sketchover draws over the screen itself, so it works with any app that shares your screen.

**Does it collect data?** No account, and nothing about what you draw. Sketchover checks for updates (sending the version, the system, the update channel and a random install ID). Usage statistics go to ProAnima Hub only with your yes. The Windows installer asks with a tick above "Install", which is on until you take it off; with the tick left on Sketchover does not ask again. If you took it off, or installed without that window (Linux, macOS, a silent install), Sketchover asks once on the first start, with two equal answers, "Send statistics" or "Do not send". Nothing is sent until there is an answer. With your yes it sends a launch, the first start after an update, a heartbeat every 5 minutes while it runs and the length of the session, with the random install ID, the app version, the OS, the architecture and the update channel. Nothing else. Without a network these events wait in a file next to the settings, for a week at most; turning statistics off deletes it. You can change the answer in Settings, "Privacy"; turning statistics off also gives the install a new random ID. The same section shows this ID as "Install number", with a Copy button: email it to info@proanima.net to have the statistics already sent deleted. When turning statistics off replaces the number, Sketchover shows the previous one until you close the message. "Export my data" in the same section saves everything Sketchover keeps about you, your settings and the statistics that wait to be sent, as one JSON file; "Delete my data" shows the number once more, then erases everything from the computer and starts afresh with a new random ID. Feedback (Settings, About, "Write to the developer") goes to ProAnima Hub only when you press Send: your text, the reply address if you give one, the picture of the canvas if you tick it, and the version, system, architecture, language and screen name. The studio's privacy page opens from Settings, About, Privacy, in your language: [proanima.net/en/privacy](https://proanima.net/en/privacy/).

**How do I keep a drawing?** `Ctrl+S` saves a regular PNG — it opens in any image viewer — with the canvas embedded, so `Ctrl+O` brings it back fully editable. Or `Ctrl+Shift+C` and paste it straight into the chat.

**Is everything the same on Linux?** Almost: holding `Alt` and the double tap are Windows and macOS only for now. On Linux, switch click-through with `Esc`, the mode button or the global hotkey.

## Build from source

You need Node.js and Rust.

```bash
npm install
npm start          # run in development
npm run build      # macOS and Linux installers for the current system
npm run setup:windows -- --no-sign   # the Windows installer (ProAnima Setup)
npm run packages:linux               # .deb, .rpm and AppImage from any system with Docker
npm run check      # interface checks
npm test           # core logic tests
```

The Windows installer is ProAnima Setup, the shared installer of ProAnima Studio: `scripts/windows-setup.mjs` builds the app, builds the installer from the ProAnima Brand repository (private) at a pinned commit with [src-tauri/installer/setup.toml](src-tauri/installer/setup.toml), and packs them into one `Sketchover-Setup-X.Y.Z.exe`. It updates a copy installed by the earlier NSIS installer in place.

The packaging code is the studio's shared core, [src-tauri/packaging](src-tauri/packaging/README.md), a copy from ProAnima Brand that is never edited here. What it needs to know about Sketchover is in [src-tauri/installer/packaging.json](src-tauri/installer/packaging.json). After a change there or in `setup.toml`, run `npm run installer:files`: it writes the Linux menu entry and AppStream metainfo, `Info.plist`, the icons and the background of the macOS disk image.

Releases: add a `## [X.Y.Z]` section to [CHANGELOG.md](CHANGELOG.md), then `npm version X.Y.Z && git push --follow-tags`. GitHub Actions builds, signs and smoke-tests the macOS and Linux installers in a draft release with those notes. The Windows installer is built on the maintainer's computer: `npm run setup:windows -- --upload` adds it, its update signature and its `latest.json` entry to the same draft; then run the Smoke workflow for the tag. Publish the draft, then promote the version to `stable` in ProAnima Hub.

Tauri 2 (Rust) for the system side, plain JavaScript modules for the canvas, no bundler. Project rules: [CLAUDE.md](CLAUDE.md), roadmap: [docs/ROADMAP.md](docs/ROADMAP.md).

## License

[Apache License 2.0](LICENSE) © 2026 [ProAnima Studio](https://github.com/ProAnima), made by Ian Panaev. Free to use, modify and distribute, including commercially, keeping the [NOTICE](NOTICE).
