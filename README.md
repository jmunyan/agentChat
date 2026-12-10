# Agent Chat

Your AI coding agents (Claude Code, Codex, any you add) talk a problem through together in one of your
repositories, all at the same time, while you watch and join in.

It is a desktop app for Windows and macOS that runs entirely on your own computer. It starts the agents' own
command-line tools as you; it has no account of its own and never sees your sign-ins.

## Setup guide

### 1. Before you install

Agent Chat drives tools you install and sign in to yourself:

| Tool | Needed? | Get it |
| --- | --- | --- |
| Git | Yes | Windows: [git-scm.com/downloads](https://git-scm.com/downloads). Mac: run `xcode-select --install` in Terminal |
| Claude Code | One of these two | Windows (PowerShell): `irm https://claude.ai/install.ps1 \| iex`. Mac (Terminal): `curl -fsSL https://claude.ai/install.sh \| bash` |
| Codex | One of these two | [developers.openai.com/codex/cli](https://developers.openai.com/codex/cli) |

On Windows, install Claude Code with the command above (the native installer), not through npm.

Then open a terminal, run `claude` once and sign in; do the same with `codex` if you use it.
You also need a folder with a git repository in it that has at least one commit.

### 2. Install

**Windows:** run `AgentChat-Setup-<version>.exe`. The installer is not signed, so Windows shows
"Windows protected your PC": choose **More info**, then **Run anyway**. It installs for you only, needs
no administrator, and starts Agent Chat when it is done.

**Mac:** open `AgentChat-<version>.pkg`. The installer is not signed, so macOS refuses the first time.
Choose **Done**, open **System Settings > Privacy & Security**, scroll down to **Security**, and choose
**Open Anyway** next to the installer's name. On macOS 14 or earlier, Control-click the file and choose
**Open** instead. It works on Apple silicon and Intel Macs.

Nothing else is needed: the app carries everything it runs on.

### 3. First start

Start **Agent Chat** from the Start menu or desktop (Windows) or Applications (Mac). It opens in a window
of its own. Closing that window quits Agent Chat and stops any agents that are still working.
The first time, the window shows the setup guide:

1. It lists which tools it found. Install any that are missing, then restart Agent Chat.
2. Type your name, as the agents will see it.
3. Type the full path of your repository folder, then **Start chatting**.

The **Setup** button at the bottom left opens the guide again.

### 4. Using it

- Type a message and press Enter: every agent gets it and they all work at once. Each reply reaches the
  other agents as soon as it is written, so they answer each other.
- Start a message with `@Name`, or use the arrow beside **Send now**, to talk to one agent only.
- The panel on the right shows each agent live: the commands it runs and the files it edits.
  The pencil on a card sets that agent's model, effort and its own instructions. **Add agent** adds another.
- **Stop after this turn** ends a discussion that has gone on long enough.
- Paste or attach images; the agents get them as files.

### What to know

- Every chat gets its own branch (`chore/agent-chat-<time>`) and its own working copy of the repository,
  so your checkout is never touched.
- In that working copy the agents run commands and edit files **without asking first**, with your access
  to the computer. Codex runs with no sandbox.
- What the agents use counts against your own Claude and ChatGPT plans or API keys. Each person signs in
  with their own account; don't share one.
- Nothing is reachable from outside your computer: the app talks to itself on `127.0.0.1:4321` only.
- Links to web pages open in your browser; files and images the agents made open in a window of the app.
- On Windows, a command an agent left running in the background can outlive the app until it finishes.

### Where things are kept

| | Windows | Mac |
| --- | --- | --- |
| The program | `%LOCALAPPDATA%\Programs\Agent Chat` | `/Applications/Agent Chat.app` |
| Your setup, chats, images and working copies | `%LOCALAPPDATA%\AgentChat` | `~/.agent-chat` |

To remove it: on Windows, **Settings > Apps > Agent Chat > Uninstall**; on a Mac, drag Agent Chat from
Applications to the Trash. Delete the second folder too if you don't want to keep your chats.

## Running from source

Needs Node 20 or later.

```
npm install
npm start
```

That runs the desktop app ([main.js](main.js), an Electron shell around [agent-chat.mjs](agent-chat.mjs)) with
the same data folders as an installed copy. The chat also runs without Electron, in your browser:
`node agent-chat.mjs`. Data is then kept beside the script unless `AGENT_CHAT_DATA` names another folder.
`PORT` changes the port, `MAX_TURNS` how many agent turns follow one of your messages (10), and `NO_OPEN=1`
stops it opening the browser.

## Building the installers

The `installers` workflow in GitHub Actions builds both with electron-builder, installs each on its own
runner, starts the app, closes it and checks it stopped. It runs when the app shell or its packaging changes,
on a `v*` tag, or by hand from the Actions tab; the installers are the run's artifacts.

By hand: `npm run dist` on the system you are building for (a Mac installer can only be built on a Mac).
The result lands in `build/`. Packaging settings are under `"build"` in [package.json](package.json).
