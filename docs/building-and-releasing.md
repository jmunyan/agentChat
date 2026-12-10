# Building and releasing

How to run from source, how the installers are made and tested, how to put out a new version, and where
the icon comes from. Back to the [documentation index](README.md).

## Running from source

Needs a current Node (the workflow builds with Node 22) and git. The agents' tools are needed to chat, not to start the app.

```
npm install
npm start
```

`npm start` runs the desktop app (`electron .`). It uses the same per-user data folder as an installed
copy; set `AGENT_CHAT_DATA` to keep it apart.

`node agent-chat.mjs` runs the chat without Electron and opens it in the system browser. It needs no
`npm install`, since the server has no dependencies. Settings are in
[Data and configuration](data-and-configuration.md#environment-variables).

There is no build step, no bundler and no test suite. The only automated check is the installer workflow
described below.

## What the installers are

| | Windows | Mac |
| --- | --- | --- |
| File | `AgentChat-Setup-<version>.exe` | `AgentChat-<version>.pkg` |
| Made with | electron-builder, NSIS target | electron-builder, pkg target |
| Processors | x64 | Universal: Apple silicon and Intel in one app |
| Installs to | `%LOCALAPPDATA%\Programs\agent-chat` | `/Applications/Agent Chat.app` |
| Needs an administrator | No; it installs for the current user | Yes, as any package that writes to `/Applications` does |
| Behaviour | One click: installs, adds Start menu and desktop shortcuts, opens the app | The standard macOS installer steps |
| Signed | No | The app is signed ad hoc; the package is not signed |
| Size, version 0.1.0 | About 120 MB | About 224 MB |

The Windows folder is named after the package (`agent-chat`), not the product name. electron-builder does
that for one-click, per-user installs.

Each installer contains the Electron runtime and four of the repository's files: `main.js`,
`agent-chat.mjs`, `codex.md` and `installer/icon.ico`. That list is `build.files` in `package.json`. A new
file the app needs at run time must be added there or it will be missing from the installed app.

## Packaging settings

All under `"build"` in `package.json`.

| Setting | Value | Why |
| --- | --- | --- |
| `appId` | `com.github.jmunyan.agentchat` | Identifies the app to both systems. Changing it makes an update look like a different app. |
| `productName` | `Agent Chat` | The name users see. |
| `directories.buildResources` | `installer` | Where electron-builder finds `icon.ico` and `icon.icns`. |
| `directories.output` | `build` | Where installers are written. Ignored by git. |
| `nsis.artifactName`, `pkg.artifactName` | See the table above | Fixed file names, without spaces. |
| `mac.target` | `pkg`, `universal` | One installer for every Mac. |
| `mac.identity` | `"-"` | Ad hoc signing. Without any signature the app will not start on Apple silicon. |
| `mac.hardenedRuntime` | `false` | Required with ad hoc signing, or the app fails to load Electron's own frameworks. |
| `pkg.identity` | `null` | Do not look for a certificate to sign the package with. |
| `pkg.installLocation`, `pkg.isRelocatable` | `/Applications`, `false` | Always install there, even if another copy exists elsewhere. |

## Building by hand

```
npm ci
npm run dist
```

This builds the installer for the system you are on and writes it to `build/`. A Mac installer can only be
built on a Mac. A Windows build on a machine without administrator rights or Developer Mode may fail while
electron-builder unpacks its signing tools; `npx electron-builder --win --dir` still produces the unpacked
app in `build/win-unpacked` for testing.

## The installer workflow

`.github/workflows/installers.yml` builds both installers on GitHub's machines, one job each.

**It runs** when a push changes `installer/`, `main.js`, `package.json`, `package-lock.json` or the
workflow itself; on any tag starting with `v`; and by hand from the Actions tab. A change to
`agent-chat.mjs` alone does not start it: run it by hand, or tag.

**Each job** installs dependencies, builds the installer, installs it silently on that machine, and then
checks the installed app:

| Check | Windows | Mac |
| --- | --- | --- |
| Installed where the README says | Yes | Yes |
| Start menu shortcut exists | Yes | |
| Runs on both processor types, signature valid, icon present | | Yes |
| The app answers on its local address and finds git | Yes | Yes |
| The page contains the setup guide | Yes | Yes |
| The per-user data folder was created | Yes | Yes |
| The only window that appeared is the app's | Yes | No Terminal was opened |
| Closing it ends the app and frees the port | By closing the window | By asking the app to quit |

The agents' tools are not installed on those machines, so a real conversation is never run there. That is
tested by hand.

**The installers** are attached to the run as two artifacts, `windows-installer` and `mac-installer`. To
fetch them with the GitHub CLI:

```
gh run list --workflow installers --limit 5
gh run download <run id> -D dist
```

Artifacts are kept for 90 days and can be downloaded only by people with access to the repository.

Cost: the repository is private, and GitHub counts Mac minutes at ten times the rate of Linux ones. Mac
runners are also sometimes slow to become available; a job that waits 15 minutes for one is cancelled by
GitHub and can simply be run again.

## Putting out a new version

1. Change `"version"` in `package.json` and run `npm install` so `package-lock.json` matches.
2. Update the version in the installer file names in `README.md`.
3. Commit, then tag the commit `v<version>` and push the tag. The workflow builds both installers.
4. When both jobs are green, download the artifacts and try each installer on a real machine. Have a short
   conversation with both agents, and close the window while one is working.
5. Send the two files to whoever needs them.

A new installer is needed only for changes outside the chat code: `main.js`, Electron, the icon,
`package.json`. Everything in `agent-chat.mjs` and `codex.md` reaches users through the Update button as
soon as it is on `main`, with no build; see [Updates](updates.md). Running a new installer over an old
copy leaves the data folder alone and takes precedence over any earlier download.

## Signing

The warnings users see on first install go away only with real certificates.

- **Windows** needs a code-signing certificate. Give electron-builder its file and password through the
  `CSC_LINK` and `CSC_KEY_PASSWORD` environment variables in the workflow.
- **Mac** needs an Apple Developer account. Set `mac.identity` to the Developer ID Application
  certificate's name and `pkg.identity` to the Developer ID Installer one, set `hardenedRuntime` to `true`,
  and add notarization. electron-builder's documentation covers each step.

## The icon

The icon is the Argo Industries flame, white on a black rounded tile. It is not covered by the MIT
license; see the notice at the end of `LICENSE`. A bare flame would vanish against
either a light or a dark taskbar, hence the tile.

| File | Used for | Made as |
| --- | --- | --- |
| `installer/icon.ico` | The Windows app, its shortcuts and installer; the window's icon | 16 to 256 px. Tile fills the square, corner radius 20%, flame 70% of the height. |
| `installer/icon.icns` | The Mac app | 1024 px. Tile inset about 10% on each side, corner radius 22.5%, flame 68% of the tile's height. |
| Inline SVG in `PAGE`, in `agent-chat.mjs` | The page's tab icon, when the chat runs in a browser | The flame's SVG path on a rounded rectangle, written into the page as a data address. |

The two files were generated once, with a short Pillow script, from the white flame in the Argo Industries
brand sheet. Neither the script nor the brand sheet is in this repository. To change the icon, regenerate
both files from the brand sheet at the sizes above and replace them; nothing else refers to them.

The Mac installer file itself has the system's generic package icon. Giving it a custom one is not
something a package supports.
