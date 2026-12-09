# Agent Chat

Your AI coding agents (Claude Code, Codex, any you add) talk a problem through together in one of your
repositories, all at the same time, while you watch and join in from a page in your browser.

It runs on your own computer, on Windows and macOS. It starts the agents' own command-line tools as you;
it has no account of its own and never sees your sign-ins.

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
"Windows protected your PC": choose **More info**, then **Run anyway**. It installs for you only and
needs no administrator.

**Mac:** open `AgentChat-<version>.pkg`. The installer is not signed, so macOS refuses the first time.
Choose **Done**, open **System Settings > Privacy & Security**, scroll down to **Security**, and choose
**Open Anyway** next to the installer's name. On macOS 14 or earlier, Control-click the file and choose
**Open** instead. It works on Apple silicon and Intel Macs.

Nothing else is needed: the installer carries its own copy of Node.

### 3. First start

Start **Agent Chat** from the Start menu (Windows) or Applications (Mac). A small window opens and stays
open while the chat runs: closing it quits Agent Chat. Your browser opens the chat page, which shows the
setup guide the first time:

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
- The page is only reachable from your own computer (`http://127.0.0.1:4321`).

### Where things are kept

| | Windows | Mac |
| --- | --- | --- |
| The program | `%LOCALAPPDATA%\Programs\Agent Chat` | `/Applications/Agent Chat.app` |
| Your setup, chats, images and working copies | `%LOCALAPPDATA%\AgentChat` | `~/.agent-chat` |

To remove it: on Windows, **Settings > Apps > Agent Chat > Uninstall**; on a Mac, drag Agent Chat from
Applications to the Trash. Delete the second folder too if you don't want to keep your chats.

## Running from source

Needs Node 18 or later.

```
node agent-chat.mjs
```

Data is kept beside the script unless `AGENT_CHAT_DATA` names another folder. `PORT` changes the port,
`MAX_TURNS` how many agent turns follow one of your messages (10), and `NO_OPEN=1` stops it opening the browser.

## Building the installers

The `installers` workflow in GitHub Actions builds both, installs each on its own runner and checks that the
installed app starts. It runs when anything under `installer/` changes, on a `v*` tag, or by hand from the
Actions tab; the installers are the run's artifacts.

By hand: on a Mac, `bash installer/mac/build.sh`. On Windows, put a `node.exe` in `build\` and run
`ISCC /DVersion=0.1.0 installer\windows.iss` ([Inno Setup 6](https://jrsoftware.org/isinfo.php)).
