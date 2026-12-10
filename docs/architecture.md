# Architecture

How the parts fit together, what happens when the user sends a message, and how the app starts and stops.
Back to the [documentation index](README.md).

## The parts

```mermaid
flowchart LR
  subgraph app["Agent Chat (one Electron process)"]
    shell["main.js<br/>window, links, quit"]
    server["agent-chat.mjs<br/>local server on 127.0.0.1:4321"]
  end
  page["The page<br/>shown in the app's window"]
  claude["claude -p<br/>Claude Code"]
  codex["codex exec<br/>Codex"]
  tree[("The chat's working copy<br/>its own git branch")]
  data[("Data folder<br/>chats, images, settings")]

  shell --> server
  page -- "POST: messages, settings" --> server
  server -- "event stream: live updates" --> page
  server -- "starts, resumes, reads JSON events" --> claude
  server -- "starts, resumes, reads JSON events" --> codex
  claude --> tree
  codex --> tree
  server --> data
```

- **`agent-chat.mjs`** is the whole chat. It is a plain Node HTTP server that serves one page, keeps the
  conversation's state, and runs the agents' command-line tools as child processes.
- **`main.js`** is the desktop shell. It loads `agent-chat.mjs` into Electron's main process and opens a
  window on the server's address. The page and server talk over HTTP exactly as they do in a browser, so
  there is no Electron-specific code in the page and no preload script.
- **The agents** are the user's own installed tools, started once per turn and resumed by session id.
- **The working copy** is a git worktree that belongs to one chat. Agents never run in the user's own
  checkout.

## What happens when the user sends a message

```mermaid
sequenceDiagram
  participant P as Page
  participant S as Server
  participant A as Agent A
  participant B as Agent B
  P->>S: POST /say
  S->>S: post(): save, add to A's and B's inboxes
  S-->>P: msg event
  par both at once
    S->>A: start tool, prompt on stdin
    S->>B: start tool, prompt on stdin
  end
  A-->>S: JSON events (tool calls, text)
  S-->>P: activity events
  A-->>S: result
  S->>S: post(): save, add to B's inbox
  S-->>P: msg event
  B-->>S: result
  S->>S: post(): save, add to A's inbox
  Note over S,B: B's next turn starts as soon as B is free, with A's reply in its inbox
```

Step by step, in the code's own names:

1. **`say`** resets the turn budget to `MAX_TURNS`, works out the audience (the agents picked in the Send
   menu, else those named with `@Name`, else everyone), and calls `post`.
2. **`post`** adds the message to the chat's history, puts a copy in the inbox of each recipient, saves the
   chat, appends to the transcript, tells the page, and calls `agentLoop` for each recipient.
3. **`agentLoop`** runs one agent. While that agent has something in its inbox, turns are left and no stop
   was asked for, it takes everything in the inbox, prepends the rules if they are new or changed, and
   calls the kind's `ask` function. One agent never runs two turns at once: a message that arrives while it
   is working waits in the inbox for its next turn.
4. **`ask`** starts the tool through `run`, which reads the tool's output a line at a time as JSON events.
   Tool calls and commands become activity lines; the final text becomes a reply.
5. **The reply** goes back through `post`, to the audience and to anyone it names, so the other agents'
   loops start again.

The conversation ends when every inbox is empty, the turn budget runs out, or the user chooses
**Stop after this turn**.

### The rules of a conversation

| Rule | Where |
| --- | --- |
| One user message allows `MAX_TURNS` agent turns in total (10 by default), shared between all agents. | `say`, `agentLoop` |
| A reply goes to the rest of the user's audience and to any agent it names with `@Name`. | `replyTargets` |
| A reply that is exactly `DONE` is shown but passed to nobody. This is how a discussion winds down. | `replyTargets` |
| A message to some agents only sets the audience; those agents then talk among themselves until the user writes again. | `say` |
| If a tool exits with an error, the messages it was given go back in its inbox and a System message quotes the error. | `agentLoop` |
| Stop lets turns in progress finish and starts no new ones. | `/stop` route, `agentLoop` |
| An agent that ends a turn with no text gets an activity note, not a message. | `agentLoop` |

## A chat and its working copy

`newChat` gives each chat:

- an **id**: the UTC date and time as 14 digits;
- a **branch**: `chore/agent-chat-<id>`;
- a **working copy**: `worktrees/agent-chat-<id>` in the data folder, made with `git worktree add`.

The branch starts from the first of these that exists: `origin/HEAD`, `origin/main`, `origin/master`,
`HEAD`. A `git fetch origin` is tried first and its failure is not fatal. A repository with no commits is
refused with a message.

Because the working copy is a git worktree, its branch belongs to the user's repository. Commits an agent
makes there are visible from the user's own checkout as that branch.

Switching chats (`switchTo`) is refused while any agent is working. Starting a new chat is refused while
the current one is still empty.

## Starting up

In the desktop app, `main.js` runs first:

1. Takes Electron's single-instance lock. A second copy quits at once and the first shows its window.
2. Sets `NO_OPEN=1` and, unless already set, `AGENT_CHAT_DATA` to the per-user data folder.
3. On macOS, asks the user's login shell for its `PATH`, because an app started from Finder gets a bare
   one that does not include `claude`, `codex` or Homebrew.
4. Imports `agent-chat.mjs`, which starts the server. In the installed app this is either the copy that
   was installed or a newer one the Update button downloaded; `loadChat` decides. See
   [Updates](updates.md#how-it-works).
5. When Electron is ready, opens the window on `http://127.0.0.1:4321`. If the server is not listening
   yet, the load is retried every 300 ms.
6. Lends the server its folder dialog, as `globalThis.pickFolder`. See
   [Choosing the project folder](#choosing-the-project-folder).

`agent-chat.mjs` itself, on load:

1. Reads `config.json`. Without it there is no open chat and the page shows only the setup guide.
2. With it, `start` opens the most recently updated chat whose working copy still exists, or makes a new
   one.
3. Listens on `127.0.0.1` at the port. If the port is taken, it assumes another copy is running and opens
   the page (unless `NO_OPEN` is set). Run by itself it then exits, having nothing left to do.

`main.js` must not `await app.whenReady()` at the top level. Electron holds its ready event until the main
file has finished loading, so that would never return.

## Choosing the project folder

A web page cannot learn the full path of a folder the user picks, so the page cannot do this by itself.

- In the desktop app, `main.js` sets `globalThis.pickFolder`, a function that opens the system's folder
  dialog on the app's window and returns the folder chosen. The server and the shell share one process,
  so the server can call it directly: the page posts to `/pick`, the server calls `pickFolder`, and the
  path comes back in the answer. The page still has no access to Node and there is still no preload
  script.
- Run without Electron (`node agent-chat.mjs`), nothing sets `pickFolder`. `GET /setup` reports
  `picker: false` and the setup guide shows a text field for the path instead.

Either way the path is checked by `setup` in the same way before it is saved.

## Shutting down

Closing the window calls `app.quit()`. On the way out, the `exit` handler in `agent-chat.mjs` stops every
agent that is still running, together with what it started:

- on Windows, `taskkill /T /F` on each agent's process tree;
- elsewhere, a signal to each agent's process group. Agents are started detached for this reason.

The same handler runs for `SIGINT`, `SIGTERM` and `SIGHUP`, so Ctrl+C in a terminal behaves the same way
when the chat is run without Electron.

A turn cut short by quitting is not reported as a failure. What happens to the messages that turn was
answering depends on timing:

- If the app sees the agent stop before it ends itself, the messages are put back in the agent's inbox and
  saved. The agent gets them again with the next thing the user says to it.
- If the app ends first, the chat's file stays as it was last saved. The messages are still in the inbox
  there only if nothing else was saved after the turn began. If another agent replied in the meantime,
  they are gone from the inbox, and the interrupted agent will not answer them unless asked again. They
  remain in the visible history either way.

What this does not reach is described in [Known limits](known-limits.md).

## Why it is built this way

- **One file, no dependencies.** The server uses only Node's standard library, so it can run anywhere Node
  runs and there is nothing to update or audit except Electron.
- **HTTP between page and server, even inside Electron.** The same code runs in a browser and in the app,
  and the page needs no special access.
- **The agents' own tools, not their APIs.** Agent Chat never handles a sign-in or an API key; each tool
  uses the login the user gave it. This also matters for the terms; see
  [Terms and branding](terms-and-branding.md).
- **A working copy per chat.** Agents edit and run code without asking, so they are kept away from the
  user's own checkout.
