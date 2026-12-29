# Changelog

All notable changes to Sketchover. The release workflow takes the notes for each version from this file.

## [Unreleased]

### Added

- **Windows:** the installer asks about usage statistics with a tick above "Install". Leave it on and Sketchover does not ask again; take it off and nothing is sent, Sketchover asks once itself. An answer you gave in Sketchover before stays, and you can change it in Settings, Privacy.
- **Install number** in Settings, Privacy: the random number of this install, with a Copy button. The studio finds the statistics of this install by it if you ask for them to be deleted. Turning statistics off gives the install a new number, so Sketchover shows the previous one until you close the message, and "Delete my data" shows the number before it erases anything.
- **Linux:** Sketchover has a page in the software centre (GNOME Software, KDE Discover) with its description in eleven languages, and a sharp icon in every size.

### Changed

- **Windows:** the installer is built from ProAnima Setup of ProAnima Brand 2.19.0.
- The texts about statistics, update checks and feedback name everything that is sent: the architecture, the update channel and the random install number too.
- **Linux:** the licence and the notice of the `.rpm` are in `/usr/share/licenses/sketchover/`, where Fedora and openSUSE look for them.

## [0.6.1]

A security release. The updater and the network libraries move to fixed versions, About gains the studio's privacy and legal pages, the list of third-party licences and the build number, and Windows gets the installer every ProAnima app uses.

### Security

- **Updater archive library.** The updater now uses zip 9.10.0 in place of 4.6.1, which had flaws in unpacking archives (RUSTSEC-2026-0548, CVE-2026-115905, and five more zip advisories). Thanks for the report in #16.
- **Network and parsing libraries** moved to fixed versions: rustls 0.23.47, rustls-webpki 0.103.17, webpki-root-certs 1.0.12, serde_json 1.0.157, url 2.5.9 and cookie 0.18.4. A dependency check now finds no known vulnerabilities.
- When the signature of an update names its version, Sketchover checks that it is the version the update server announced.

### Added

- **Privacy** in Settings, About opens the studio's privacy page in the language of the app.
- **Third-party licences** in Settings, About shows every library, font and icon set inside Sketchover with its full licence text. The list is gathered automatically each time the app is built.
- **Legal information** in Settings, About opens the studio's legal page in the language of the app.
- **The product website** in Settings, About opens in all eleven languages of the app.
- **Build number** next to the version in About and in Copy details, so a support message names the exact build.
- **Your data** in Settings, Privacy: save everything Sketchover keeps about you as one JSON file, or delete it from the computer.
- **Support the project** in Settings, About: a way to offer help to the studio. Every feature stays free.
- The language you pick in the Windows installer becomes the language of the app. It is taken once: later you change it in Settings.

### Changed

- **Statistics, only with your consent,** now also count the length of a session and the first start after an update, as the consent question says. Without a network they wait in a file for a week at most; turning statistics off deletes it at once.
- **About** is shorter: the product site, What's new, a letter to the developer, licences, legal information and privacy are six icons in one bar with their names on hover and focus, and Copy details sits next to the version and confirms in place.
- **Feedback** answers the ProAnima Hub check that a person is sending it, so the form keeps working when that check is on.
- **A new Windows installer.** Sketchover for Windows now comes as one file, `Sketchover-Setup-0.6.1.exe`, the installer every ProAnima app uses: one window in the Sketchover colours, in all 11 languages including Hindi, with a desktop shortcut you can leave out. It needs no administrator rights and installs for you alone. To remove Sketchover, use Installed apps in Windows Settings; your settings stay unless you ask to remove them too. Copies from the earlier installer are updated where they are: press Update in the app or run the new file, and Installed apps shows Sketchover once.
- **The app icon** is now the ProAnima Sketchover icon, as in About: on the program, its shortcuts, the installers, the taskbar and the Dock.
- **The macOS disk image** opens in the same look as the Windows installer: dark, in the Sketchover colours, with labels you can read in light and dark mode.
- **Linux packages** describe Sketchover in the applications menu in all 11 languages, bring a sharper 512 px icon, and include the copyright notice and the licence.

## [0.6.0]

Sketchover now looks and behaves like every ProAnima app: settings in the studio order, statistics only with your consent, feedback through ProAnima Hub, an update channel, and a toolbar, tour and dialogs rebuilt on the ProAnima Brand components.

### Added

- **Settings in the ProAnima order.** General (language, start with the system, the tour), Keyboard shortcuts, Updates, Privacy, Advanced and About, in the same order and with the same names as in every ProAnima app. `Ctrl+,` (`⌘,` on macOS) opens and closes Settings; the key can be changed like any other.
- **Update channel.** Settings, Updates, lets you choose Stable or Beta; About shows the channel when it is Beta. A found update has a What is new button with its release notes, and it is installed only when you press Update.
- **Feedback.** About has a Feedback form: write what happened or what could be better, add a reply address if you want an answer and, if you tick it, the picture on the canvas. It goes to ProAnima Hub only when you press Send, with the version, system, language and screen name, and you get a reference number. If sending fails, your text stays in the form, ready to send again.
- **Reset settings** under Advanced asks first, then brings every setting back to its default and clears the canvas. Your statistics answer, the install ID and the finished tour stay.
- **About** shows the app icon, Sketchover by ProAnima, the version, the copyright line, the product website in your language, What is new (the release notes) and Copy details, which puts the version, the system and the language on the clipboard for a support message.
- **Tooltips with keys.** Hover over a toolbar button and, after a short pause, a tooltip shows its name and its current key as key caps. The mode button names the keys that work right now: `Esc` while drawing, the global hotkey and the double tap in click-through.
- **Double-click the grip** to put a moved toolbar back in its place.

### Changed

- **A calmer, more consistent interface.** Buttons, switches, lists, key caps, messages and cards follow the ProAnima components: one hover and press response everywhere, a visible focus ring for the keyboard, and no motion when the system asks to reduce it. Messages at the bottom carry a coloured dot — green for done, orange for a warning, red for an error — and errors stay longer.
- **A toolbar you can read at a glance.** The tools stand in small clusters — select, brush and highlighter, lines and shapes, text, laser and eraser — the colors form one compact palette, and the width is one segmented switch. The second row keeps the mode, undo, fading ink and the board on the left, and screenshots, files, Help, Settings and Hide on the right. The grip runs down the left edge. The accent marks only the chosen tool; things that are switched on get a quiet plate, and the mode button is a soft status badge that keeps its width when the mode changes.
- **Settings never run off the screen.** The panel scrolls inside the screen height. Drag the toolbar to the lower half of the screen and Settings open upwards. Settings that act at once are switches, the update channel is a two-part switch, and the update progress shows as a thin brand bar.
- **The tour stops at each part of the toolbar** — seven stops after the welcome — with dots that show where you are and a cross that skips it at any point. Its buttons use the shared ProAnima wording (Skip, Take the tour, Next, Back), and Settings → *Take the tour* shows it again.
- The hide button now reads "Hide the canvas" in every language: on macOS there is no tray, only the menu bar.
- **The statistics question and the feedback form are real dialogs**: the keyboard stays inside them and the rest of the interface waits. After you send feedback the form closes and the reference number appears in a message; if sending fails, the form says why (too many messages, the picture is too large, the address is not valid) and keeps your text.
- **The cheat sheet** lists the action on the left and its keys on the right, and no longer overlaps the toolbar on a low screen.
- Brand files updated to ProAnima Brand 2.13.9.
- **Tray icon in the ProAnima style.** The tray shows the one-colour Sketchover mark instead of the colour app icon: light on a dark Windows taskbar and dark on a light one (it follows a theme change), a template image in the macOS menu bar that the system tints, and the light mark on Linux.
- An empty button no longer shows next to the update status while a check is running.
- The update setting now reads "Check for updates automatically" and is stored under the shared key `updates.auto`; your choice is kept. About no longer shows a personal name or an email address, and the installer names the publisher "ProAnima Studio".
- **Languages follow the ProAnima set.** The language menu lists the same 11 languages in the same order as every ProAnima product, with Portuguese shown as Português (Brasil) and Chinese as 简体中文. The system language is picked by its full tag first (pt-PT and zh-TW find their language too), then English. A language you chose before is kept. Shared phrases such as the consent question now come word for word from ProAnima Brand, so a few German, Spanish, French, Portuguese, Chinese, Japanese and Korean update phrases read slightly differently.
- **Statistics only with your consent.** Sketchover sends no usage statistics until you answer one question, asked once as the last step of the first start (and once on installs set up before, where the old default no longer counts as a yes): "Send statistics" or "Do not send", side by side. If you had turned statistics off before, that answer is kept. The switch moved from Updates to a new "Privacy" block in Settings, which also says what update checks send; it takes effect at once, and turning it off gives the install a new random ID.

## [0.5.1]

A polish release: every tool was re-tested by driving the real app, the interface was checked in all 11 languages on laptop and desktop screens, and every translation was proofread. No new features — just fewer surprises.

### Fixed

**Text and blocks**
- The text tool works on the first click again: the text field no longer closes empty right after it opens.
- Double-clicking a text or a block to edit it puts the cursor at the end instead of selecting the whole text, so one keystroke no longer wipes it.
- After you finish typing, nothing stays secretly selected: `Delete`, a new color or `Esc` no longer act on the block you just wrote.

**Arrows and selection**
- Clicking an arrow that connects two blocks no longer detaches it: a tiny hand tremor is not a drag any more (moving starts after 3 px).
- A click with the arrow tool inside a block or a screenshot no longer leaves a stray dash or a lone arrowhead.
- An arrow that starts and ends in the same block is no longer glued to its center.

**Drawing and pointer**
- A stroke ends when the mouse button is released outside the canvas — for example after holding the hold key mid-stroke — instead of drawing on without a pressed button.
- On touch screens and pens, a second finger no longer interrupts the stroke you are drawing.
- The accidental dot removed after a double-click can no longer come back with redo.

**Laser, highlighter, screenshots**
- The laser dot stays visible while you hold the button still, not only while moving.
- The highlighter's selection frame is drawn outside its wide stroke instead of crossing it.
- Picking a color or width while a screenshot is selected no longer adds empty undo steps.
- A failed region screenshot frees its memory right away (a 4K frame is tens of megabytes).

**Undo and files**
- Undo hides the "Canvas cleared — press Ctrl+Z to bring it back" hint once it is no longer relevant.
- Opening a damaged or hand-edited file no longer creates shapes that cannot be selected or erased: zero-size boxes and duplicate ids are dropped, stray rotation is ignored and text size is kept within limits.

**Languages and layout**
- Arabic (right-to-left): key combinations read left to right (``Alt + ` ``, not the other way round), and the *Keys* section arrow points the right way.
- All 10 translations were proofread for consistent terms and natural wording: one word for the canvas, the board and the system tray in each language, polite forms in Japanese and Korean, French narrow no-break spaces before `:`, `?` and `!` so punctuation never wraps onto its own line, and more.
- The toolbar, Settings, the cheat sheet and every tour step were checked at 1024 and 1280 px in all 11 languages: no clipped or overlapping text.

## [0.5.0]

### Changed
- `Esc` steps back: it deselects, then removes the board, and only then switches to click-through.
- Short hints say what just happened and how to undo it: after clearing the canvas, when fading ink is turned on or off, and when a board covers the screen.
- The toolbar now fits in two even rows on laptop screens (1024–1366 px) instead of three, and the cheat sheet hides while Settings is open.
- The near-black color is outlined, so it is visible on the dark toolbar; the *Keys* section shows that it expands.

### Added
- Highlighter (`M`): a wide, see-through stroke to mark a line of text without hiding it.
- Fading ink (`F`): lines, arrows and shapes fade away by themselves after a couple of seconds — point things out without cleaning up. Text, blocks and screenshots stay; faded ink is not in undo or in saved files.
- Whiteboard: `W` for a white board, `K` for a dark one, or the board button. Press again to bring the screen back; the board hides in click-through mode and is part of copied and saved images.
- One *Keys* section in Settings for every key, saved between launches:
  - Two more global hotkeys, without a key by default: *Drawing ⇄ click-through* and *Show / hide the canvas*.
  - Choose the hold key (mouse to the windows below) as well as the double-tap key: `Alt`, `Ctrl`, `Shift`, `⌘` (macOS) or off.
  - The same click-and-press recording for global and canvas keys. A global hotkey takes its combination away from canvas keys, and you are told where a key was taken from. A combination held by another program is kept and marked in orange.
- A short tour on the first launch: it highlights the toolbar step by step — tools, color and width, screenshots and saving, undo, click-through, hiding, the cheat sheet, settings — and explains each part with your current keys, in your language. Skip it any time; take it again from Settings → *Take the tour again*. Existing installs are not shown it automatically.

## [0.4.0]

### Added
- Every canvas key can be changed: Settings → *Canvas keys* → click a key and press the new one. A key already in use moves to the new action; reset one key or all of them. The cheat sheet and toolbar tooltips show your keys.
- Choose the double-tap key for click-through in Settings: `Alt`, `Ctrl`, `Shift`, `⌘` (macOS) or off.

### Changed
- macOS: double-tap `⌘` toggles click-through by default instead of `⌥` — double `⌥` opens other apps (Claude's quick entry, for one). Holding `⌥` still sends the mouse to the windows below.

### Fixed
- Anonymous usage statistics were never sent in 0.3.0: the request ran outside the async runtime and stopped the statistics thread. Drawing was not affected.

### Install
- Linux: built on Ubuntu 22.04, so the AppImage, `.deb` and `.rpm` now also run on Ubuntu 22.04, Debian 12, Linux Mint 21 and Fedora 36 and newer (before: Ubuntu 24.04+).

## [0.3.0]

### Added
- Anonymous usage statistics for ProAnima Hub: a launch and a heartbeat every 5 minutes while Sketchover runs, with a random install ID, the app version, the OS and the architecture — nothing about what you draw. On by default; turn it off in Settings → *Send anonymous usage statistics*.

## [0.2.0]

### Fixed
- The toolbar no longer runs off the screen on small displays (1024–1366 px wide): it wraps onto a second row.
- macOS: no Dock icon — Sketchover lives in the menu bar only, as intended.

### Install
- Branded installers: the Windows setup shows the Sketchover artwork, the macOS disk image shows where to drag the app.
- Every release is smoke-tested before it is published: installed and started on clean Windows, macOS and Linux machines, with a check that the canvas is transparent.

## [0.1.0] — first release

Draw on your screen during calls — a free screen annotation tool for Windows, macOS and Linux.

### Drawing
- Brush, line, arrow, rectangle, ellipse, text, text blocks, laser pointer and eraser over every window.
- Text blocks and text with Markdown: headings, bullet and numbered lists that continue on `Enter`, **bold**, *italic*, `code`, ~~strikethrough~~. Double-click to edit with any tool.
- Arrows attach to text blocks and screenshots and follow them.
- Region screenshots (`S`): select part of the screen and it lands on the canvas — move, resize, rotate.

### Calls
- One global hotkey, `` Alt+` `` (configurable), opens the canvas on the monitor under the cursor.
- Hold `Alt` to click and scroll the windows below; double-tap `Alt` to stay in click-through mode (Windows, macOS).
- `Ctrl+Shift+C` copies the drawing as an image — paste it into the call chat.
- `Ctrl+S` saves a PNG that opens anywhere and keeps the editable canvas inside; `Ctrl+O` opens it again.

### App
- Starts with the system and waits in the tray; closing the canvas only hides it.
- Keys work on any keyboard layout: `1…0` tools, `Alt+1…8` colors, `Shift+1…3` stroke width, `F1` cheat sheet.
- Settings panel: language, hotkey, start with the system, updates, about.
- 11 languages: English, Русский, Deutsch, Español, Français, Português, 中文, 日本語, 한국어, العربية, हिन्दी.
- Signed automatic updates through ProAnima Hub.

### Install
- Windows 10/11 — `.exe`, no admin rights needed.
- macOS 11+ — one `.dmg` for Intel and Apple Silicon.
- Linux (Ubuntu 24.04+, Debian 13+, Fedora 40+) — AppImage, `.deb`, `.rpm`.

The installers are not yet signed with a paid developer certificate: on first launch Windows may show “Windows protected your PC” (More info → Run anyway), and macOS may ask you to open the app with right-click → Open.
