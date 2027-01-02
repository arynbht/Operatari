---
name: desktop-release
description: Builds, signs, updates and proves the installers of a desktop app made with Tauri or Electron. Use when a card changes the installer, its signing, the in-app update, the version number or the workflow that builds them, and before the first release anyone else installs.
---

# Releasing a desktop app

A website is fixed by the next deploy. An installed app stays on somebody's computer, with
their data, until they install the next one. So three things are settled before the first
release: who it seems to come from, how it gets the next version, and what happens to the
data when it does.

## Before anything else

- **The identifier is for good.** `identifier` (Tauri) or `appId` (Electron) names the app
  to the system and, in Tauri, its data folder. Changing it after a release makes a second
  app that can't see the first one's data.
- **One version number.** Keep it in `package.json` and point the others at it
  (`"version": "../package.json"` in `tauri.conf.json`). Add a check if `Cargo.toml` or an
  extension carries its own.
- **Build on each system.** A Windows installer comes from a Windows machine and a Mac one
  from a Mac: a matrix in CI, started by hand, by a version tag, or when the native side
  changes. Not on every commit: it takes many minutes.
- **The build runs the native tests first**, and fails when no installer file comes out
  (`if-no-files-found: error`).

## Signing

Buying a certificate, and putting its key in the CI secrets, is the owner's. Say what
unsigned means, in these words, and let them choose:

| | Not signed | Signed |
| --- | --- | --- |
| Windows, downloaded | "Windows protected your PC". It runs after More info, Run anyway | The same warning can show at first. It goes once the file and the signer have a reputation |
| Windows 11 with Smart App Control on | An unknown app is blocked, and one app can't be let through | Not blocked for being unsigned |
| Mac | Blocked until allowed in Privacy & Security. An Apple chip needs at least an ad-hoc signature (`"signingIdentity": "-"` in Tauri) | Opens, if it was also notarized |

- An EV certificate no longer skips the Windows warning. Don't recommend paying more for it.
- Sign every Windows release with the same certificate, and with a timestamp, so the
  signature outlives the certificate.
- A Mac app shared outside the App Store needs a paid Apple account, a *Developer ID
  Application* certificate **and** notarization. One without the other still warns.
- Prices and who may buy change. Look them up on the vendor's page on the day.

## Updates

Decide this before the first release: an app without an updater never gets one unless each
person installs again by hand.

- **The update key isn't the signing certificate.** Tauri's updater needs its own key pair,
  and that check can't be turned off. Lose the private key and the people who have the app
  can never be updated. It lives in two safe places, neither of them the repository.
- **The file that lists the newest version must be readable by everyone, over HTTPS.** A
  private GitHub repository's releases can't be read without a token, and a token inside an
  app is a leaked token. Use a public place for the files, or only tell the person there is
  a new version.
- On a Mac, Electron updates only a signed app, and from the `zip`, not the `dmg`.
- Ask before restarting, and never while something is unsaved.
- **No network is a normal day.** A failed check says nothing, or one quiet line.

## The data on their computer

- It lives in the system's data folder for the app, never beside the program.
- Copy the data file before the first start of a new version changes it. Take the copy with
  the database's own backup, not a file copy while it is open.
- Changes to its shape only go forward, and are numbered. An older program that finds newer
  data says so and stops. It doesn't guess.
- Removing the app leaves the data, and says where it is.

## What only the built app shows

Everything can pass in development and fail once installed. Try these in the built app:

- **Its security policy.** Development loads from a local server. The installed app has its
  own policy, and blocks fonts, pictures, inline styles and calls the other allowed.
- **A start from the icon.** It can have a shorter `PATH` than a terminal, and another
  working folder. Find other programs by full path, and say plainly when one isn't there.
- **Files added beside the program.** Read them through the framework's resource path.
- **Windows.** A program installed by npm is a `.cmd`, and isn't started by its bare name.
  Paths have spaces, and a file that is open can't be replaced.
- **A second start.** It brings the first window forward, or is refused. Two programs never
  write to one data file.

## Done means

Write down which of these was run, and on which system. What wasn't is UNTESTED.

- [ ] The installers were built by CI from a clean checkout, and their names carry the version
- [ ] Installed and opened on a system that never had it
- [ ] Installed over the previous version, with data in it: the data is there, and so is the
      copy made before the change
- [ ] Opened with no network
- [ ] Removed: the program is gone, and the data is where the app said
- [ ] The person who gets it was told what the first warning looks like, and what to click

Publishing the release and replacing the newest version are the owner's. A card builds the
files and writes the notes.

## Sources

Read 2027-01-01: Tauri's pages on [Windows](https://v2.tauri.app/distribute/sign/windows/)
and [Mac](https://v2.tauri.app/distribute/sign/macos/) signing and on its
[updater](https://v2.tauri.app/plugin/updater/), electron-builder's on
[updates](https://www.electron.build/auto-update), and Microsoft's on
[SmartScreen](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation).
The rest comes from three desktop apps built with this kit.
