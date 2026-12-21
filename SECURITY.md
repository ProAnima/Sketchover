# Security policy

## Supported versions

Only the latest release of Sketchover gets security fixes. The version is in Settings, About, and at the top of [CHANGELOG.md](CHANGELOG.md); the app offers the next one by itself.

## Reporting a vulnerability

Report it privately. Do not open a public issue, a pull request or a discussion about it.

- Write to **info@proanima.net** with "Sketchover security" in the subject, or
- use [Report a vulnerability](https://github.com/ProAnima/Sketchover/security/advisories/new) on the Security tab of this repository, if GitHub offers it.

Include:

- the version and the system: Settings, About, Copy details gives both;
- what an attacker can do and what they need for it: a file the person opens, another program on the same computer, a position on the network between the app and the update server;
- the steps to reproduce it, or a proof of concept.

Do not send the contents of your settings folder or pictures of your screen that you would not show in public. If the issue cannot be shown without them, say so and we will agree on how to pass them.

## What is in scope

- The app: the canvas files it opens (`Ctrl+O`), the commands between the window and the system side, the screenshots it takes, the links in About.
- Updates: the update check through ProAnima Hub and GitHub, `latest.json`, and the signature check before an update is installed.
- The installers: `Sketchover-Setup-<version>.exe` on Windows, the macOS disk image and the Linux packages.
- What the app sends: the update check, the statistics after your consent, feedback.

## What happens next

ProAnima Studio confirms the report within a few working days, checks it and tells you what it found. A confirmed vulnerability is fixed in a new version, and the changelog says what people need to do. Please keep the details private until that version is out. We credit you in the release notes unless you prefer otherwise.
