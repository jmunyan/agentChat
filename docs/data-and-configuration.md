# Data and configuration

Where Agent Chat saves things, what each saved file contains, and every setting that exists.
Back to the [documentation index](README.md).

## Where the data folder is

| How it was started | Data folder |
| --- | --- |
| Installed app, Windows | `%LOCALAPPDATA%\AgentChat` |
| Installed app, Mac | `~/.agent-chat` |
| `npm start` (the app, from source) | The same per-user folder as the installed app |
| `node agent-chat.mjs` | The folder that holds `agent-chat.mjs` |
| Any of these, with `AGENT_CHAT_DATA` set | That folder |

The per-user folders are chosen in `main.js` and have no spaces in their names on purpose: the agents'
working copies live inside, and paths with spaces trip up shell commands.

Running `npm start` therefore shares chats and settings with an installed copy on the same machine. Set
`AGENT_CHAT_DATA` to keep a development copy apart.

## What is in it

```
<data folder>/
  config.json              who the user is and which repository the agents work in
  agents.json              the roster
  agent-chats/
    <id>.json              one chat: sessions, messages, inboxes
    <id>.md                the same chat as a readable transcript
  attachments/
    <date>_<time>.<ext>    images the user attached
  worktrees/
    agent-chat-<id>/       one chat's working copy of the repository
  update/                  newer chat code the Update button downloaded; see Updates
```

`<id>` is the UTC date and time the chat was created, as 14 digits (`20261209201341`).

Nothing here is encrypted, and nothing is ever deleted by the app. Removing a chat means deleting its two
files and, to free the space, removing its working copy with `git worktree remove` from the user's
repository and deleting its branch.

### `config.json`

Written by the setup guide. Without it, the page shows only the guide.

```json
{ "user": "Sam", "repo": "C:/Users/sam/code/storefront" }
```

- `user`: the name on the user's messages and in the agents' rules. A letter, then up to 19 letters,
  digits, `_` or `-`. Not `System` and not an agent's name.
- `repo`: the top folder of the git repository, as git reports it. Any folder inside a repository
  is accepted. Where the path is typed (see
  [Choosing the project folder](architecture.md#choosing-the-project-folder)), it may be in quotes or
  start with `~`.

Changing the repository later affects new chats only. Existing chats keep the working copy they were
made with.

### `agents.json`

A list, in the order shown on the page. It does not exist until the first change to the roster or the end
of first-run setup; until then the built-in pair is used.

```json
[
  { "name": "Claude", "kind": "claude", "model": "", "effort": "", "color": "#c96442", "instructions": "" },
  { "name": "Codex", "kind": "codex", "model": "gpt-6.2-astra", "effort": "high", "color": "#10a37f" }
]
```

Empty `model` or `effort` means the tool's default. The limits on each field are listed under
[Changing the roster](agents.md#changing-the-roster).

### `agent-chats/<id>.json`

| Field | Meaning |
| --- | --- |
| `id` | The chat's id. |
| `title` | The user's first message, cut to 60 characters. Empty until then. |
| `created` | When it was made, as local text for display. |
| `updated` | When it was last saved, as an ISO time. Chats are listed newest first by this. |
| `branch`, `work` | The chat's branch and the full path of its working copy. |
| `agents` | One session per agent name: `kind`, `id` (the tool's session id), `started`, `rules` (which version of the rules it has been sent). |
| `history` | The messages: `who`, `text`, `images` (file names in `attachments/`), `to` (agent names), `at` (local time, for display). |
| `inbox` | Per agent name, the messages waiting for its next turn: `text` (with the sender's name in front) and `images` (full paths). |
| `audience` | The agents the user's last message went to. |

Files written by older versions are brought up to date when read (`upgrade`): `claudeId` and `codexId`
become entries in `agents`, and inbox entries that are plain text are treated as messages without images.

### `agent-chats/<id>.md`

A transcript, appended to as messages arrive: the branch and working copy at the top, then each message
with its sender and time, and attached images as Markdown image links. It is written for people to read
and is never read back by the app.

### `attachments/`

Images are saved as `<local date>_<time>.<ext>`, for example `2026-12-09_13-13-50.png`, with `-2`, `-3`
and so on added when several arrive in the same second. PNG, JPEG, GIF and WebP are accepted, up to 20 MB
each. Images are shared by all chats and passed to the agents as file paths.

## Environment variables

| Variable | Default | Effect |
| --- | --- | --- |
| `AGENT_CHAT_DATA` | See the table at the top | The data folder. |
| `PORT` | `4321` | The port the local server listens on. Read by both `agent-chat.mjs` and `main.js`. |
| `MAX_TURNS` | `10` | How many agent turns one user message allows, in total. |
| `NO_OPEN` | unset | When set, the server does not open the system browser. The desktop app always sets it. |
| `AGENT_CHAT_UPDATE_URL` | The `main` branch of `jmunyan/agentChat` on GitHub | Where the Update button reads new code from. Setting it also turns updates on when the app is run from a checkout. See [Updates](updates.md#trying-it-without-github). |

## Settings that live in the code

These are constants in `agent-chat.mjs`. Change them there.

| Constant | What it controls |
| --- | --- |
| `KINDS` | The tools that can be run, their effort levels and suggested model names. See [Agents](agents.md). |
| `PALETTE` | The colours offered to new agents, in order. |
| `RULES_VERSION`, `rules0` | The rules every agent is given, and the number to bump when they change. |
| `IMAGE_TYPES` | Which image types can be attached. |
| The built-in roster | The two agents a new installation starts with. |

## Settings the page keeps

Whether the right-hand panel is open is remembered in the page's own storage (`localStorage.agentsOpen`),
not in the data folder.
