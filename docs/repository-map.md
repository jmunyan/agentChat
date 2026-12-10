# Repository map

What every file and folder is, and where to find things inside the one large source file.
Back to the [documentation index](README.md).

## Files in the repository

| Path | What it is |
| --- | --- |
| `agent-chat.mjs` | The whole chat: the local web server, the page it serves, and the code that starts and listens to each agent. No dependencies. Runs by itself (`node agent-chat.mjs`) or inside the desktop app. |
| `main.js` | The desktop app: a small Electron shell that runs `agent-chat.mjs` in its own process and shows the page in a window. |
| `codex.md` | Extra notes sent to an agent named Codex with its rules. An example of per-agent notes; see [Agents](agents.md#notes-files). |
| `package.json` | Name and version, the `start` and `dist` scripts, and the packaging settings under `"build"`. |
| `package-lock.json` | Exact versions of the two development dependencies, Electron and electron-builder, and of everything they depend on. |
| `installer/icon.ico` | App icon for Windows: the Argo Industries flame, white on a black rounded tile. |
| `installer/icon.icns` | The same icon for macOS. |
| `.github/workflows/installers.yml` | Builds both installers on GitHub, installs each, opens the app, closes it and checks it stopped. |
| `promo/index.html` | A standalone web page that describes the app, with an animated replay of a chat. Not part of the app. |
| `README.md` | The first-time user's guide. |
| `LICENSE` | The MIT license the code is released under, copyright jmunyan, followed by a notice that the flame icon is not covered. |
| `docs/` | These pages. |
| `.gitignore` | Keeps saved data and build output out of git; see below. |

## Folders that appear but are not in git

| Path | Made by | Contents |
| --- | --- | --- |
| `node_modules/` | `npm install` | Electron and electron-builder. |
| `build/` | `npm run dist` | The installer for the system you built on, and the unpacked app. |
| `dist/` | Downloading a workflow run's artifacts | Installers fetched from GitHub. |
| `agent-chats/`, `attachments/`, `worktrees/`, `agents.json`, `config.json` | Running `node agent-chat.mjs` without `AGENT_CHAT_DATA` | The data folder, when it is beside the script. See [Data and configuration](data-and-configuration.md). |

`agent_chat.md` is also ignored. It is a leftover name from an earlier version and nothing writes it now.

## Inside `agent-chat.mjs`

The file is divided by comment banners. In order:

| Section | What is in it |
| --- | --- |
| Top of file | Imports, where the data folder is, the port, the turn limit, image types, and loading `config.json`. |
| `// --- agents ---` | `KINDS`: one entry per kind of agent, with its icon, effort levels, model names and an `ask` function that runs its command-line tool. Then the roster (`agents`, saved in `agents.json`), `mentioned` for `@Name`, and the rules every agent is given. |
| `// --- saved chats ---` | Loading and saving chats, `newChat` (makes the branch and working copy), `start`, the setup guide's tool checks and `setup`, `sessFor`, the stop-on-quit hook, and `run` (starts a tool and reads its JSON events). |
| `// --- the running chat ---` | Live state and the logic of a conversation: `post`, `replyTargets`, `agentLoop`, `say`, `editAgents`, `saveImage`, `switchTo`. Also `push`, `note` and `snapshot`, which send updates to the page. |
| `// --- updates ---` | `update`: asks GitHub whether there is newer chat code, and downloads it. See [Updates](updates.md). |
| `// --- web page ---` | `PAGE`, one template string holding the page's HTML, CSS and script. Then the HTTP server and its routes. |

The page's script, inside `PAGE`, is written densely on few lines. Its parts, in order: the HTML cleaner
(`clean`, `html`, `linkify`), mentions (`mentionify`), drawing messages, chats and agent cards, the agent
dialog, the setup guide (`openSetup`), the event stream handler, image upload, and the Send menu.

## Inside `main.js`

Top to bottom: single-instance lock, choosing the data folder, fixing `PATH` on macOS, `loadChat`, which
imports the installed `agent-chat.mjs` or a downloaded newer copy (see [Updates](updates.md)), then `open`, which creates the window, decides where links go, and lends the server
the folder dialog.
See [Architecture](architecture.md#starting-up).

## The promo page

`promo/index.html` is a single file with no build step. Upload it anywhere that serves static files.

- It loads two typefaces from Google Fonts and nothing else from the network.
- The animation is a scripted replay drawn with the page's own HTML and CSS, not a video. It loops about
  every 30 seconds, has a Pause button, and shows a still final frame for people who ask their system for
  reduced motion.
- Its demo content (a "storefront" project, a user called Sam) is invented.
- It uses plain coloured dots for the agents and carries a trademark notice in its footer.
  See [Terms and branding](terms-and-branding.md).
- Numbers in its "How it is built" section, such as the line count, are written by hand. Update them when
  they drift.
