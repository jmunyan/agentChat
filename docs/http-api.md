# HTTP API

Every request the page makes to the local server, and every event the server sends back. This is an
internal interface between two halves of one program, not a public API: it can change with any version.
Back to the [documentation index](README.md).

The server listens on `127.0.0.1` only, at port 4321 unless `PORT` says otherwise. Every request must carry
a `Host` header of `127.0.0.1:<port>` or `localhost:<port>`; anything else gets `403`.
Why is explained in [Security](security.md).

## Requests

| Method and path | Body | Does | Answers |
| --- | --- | --- | --- |
| `GET /` | | Serves the page. | `200`, HTML |
| `GET /events` | | Opens the event stream (Server-Sent Events). Sends a snapshot first, then updates. | `200`, stays open |
| `GET /setup` | | Looks for git, Claude Code and Codex and reports what it found, with the current setup. | `200`, JSON, see below |
| `GET /attachments/<name>` | | Serves one attached image. The name must match the pattern the server itself uses for saved images. | `200` or `404` |
| `GET /worktree/<path>` | | Serves one file from the open chat's working copy, so agents can link to things they made. | `200` or `404` |
| `POST /upload` | The image bytes, with an image `Content-Type` | Saves an image to `attachments/`. PNG, JPEG, GIF or WebP, up to 20 MB. | `200` `{ "name": "…" }`, or `413` |
| `POST /update` | `{ "apply"? }` | Asks GitHub whether there is newer chat code. With `apply: true`, also downloads it and restarts the app. Works before setup is finished. | `200` `{ "available": true \| false, "restarting"? }`; `404` when not the installed app; `400` if agents are working; `500` with a message if GitHub cannot be reached |
| `POST /pick` | | Opens the desktop app's folder dialog and waits for the user. Works before setup is finished. | `200` `{ "path": "…" }`; the path is empty if the dialog was cancelled or there is no dialog |
| `POST /setup` | `{ "user", "repo" }` | Checks and saves the user's name and repository, and opens or creates a chat. | `204`, or `400` with a message |
| `POST /say` | `{ "text", "images"?, "to"? }` | Sends the user's message. `images` are names returned by `/upload`. `to` lists agent names and overrides any `@Name` in the text. | `204` |
| `POST /open` | `{ "id" }` | Switches to a saved chat, or to a new one when `id` is `"new"`. Ignored while agents are working. | `204`, or `500` with a message if git refuses the new working copy |
| `POST /stop` | | Asks for no new turns to start. Ignored when nothing is running. | `204` |
| `POST /agents` | `{ "op": "add" \| "set" \| "remove", "name", … }` | Changes the roster. `add` takes `kind`, `model`, `effort`, `color`, `instructions`; `set` takes the same except `kind`. | `204`, or `400` with a message |

Details the table leaves out:

- Every `POST` except `/upload` must have a `Content-Type` of exactly `application/json`, with nothing
  after it. A `POST` with any other content type gets `404`.
- Before setup is finished, every JSON `POST` other than `/setup`, `/pick` and `/update` gets `409`. `/upload` is not held back.
- A JSON `POST` to a path that is not in the table gets `204` and does nothing.
- A body that is not valid JSON gets `400` with no message.
- Any other request gets `404`.

Error bodies are plain text, written to be shown to the user as they are.

### `GET /setup` answer

```json
{ "git": "git version 2.47.1", "claude": "2.1.330 (Claude Code)", "codex": null,
  "win": true, "user": "Sam", "repo": "C:/Users/sam/code/storefront", "error": "", "picker": true }
```

Each tool is its version line, or `null` if running it failed. Each is looked for in the same way the chat
will later run it, so a tick here means the chat can start it. `error` holds the reason the last saved
setup could not be opened at start, if any. `picker` says whether `/pick` can open a folder dialog, which
is true only in the desktop app.

### `/worktree/` details

The path is resolved inside the working copy and refused if it leaves it. The content type comes from the
file's extension (HTML, CSS, JavaScript, JSON, SVG, common images, PDF; anything else is plain text).
Responses carry `Content-Security-Policy: sandbox allow-scripts`.

The page turns `file:///` links that point into the working copy into `/worktree/` links, since a web page
cannot open `file:///` links.

## The event stream

`GET /events` is a standard `text/event-stream`. Every event is one `data:` line holding a JSON object.
The page looks at which keys are present; one event can carry several.

On connecting, and again whenever the chat is switched or setup is saved, the server sends a snapshot.

**Before setup is finished** the snapshot is just:

```json
{ "setup": true }
```

**Otherwise** it is one event with `reset: true`, followed by one `msg` event per message in the history:

| Key | Value |
| --- | --- |
| `reset` | `true`: the page clears what it shows and starts again from this. |
| `user`, `project` | The user's name and the repository folder's name. |
| `current`, `branch`, `work` | The open chat's id, branch and working copy path (with forward slashes). |
| `status` | The status line, for example `Waiting for you`. |
| `kinds` | For each kind: `icon`, `efforts`, `models`. |
| `agents` | The roster, as in `agents.json`. |
| `thinking` | For each agent name, whether it is working now. |
| `activity` | For each agent name, its recent activity lines. |
| `chats` | Every saved chat: `id`, `title`, `created`, `branch`. |

After the snapshot, updates arrive as they happen:

| Event | Sent when |
| --- | --- |
| `{ "msg": { "who", "text", "images", "to", "at" } }` | Anyone posts a message. |
| `{ "activity": { "name", "line": { "at", "text" } } }` | An agent does something. |
| `{ "thinking": { "<name>": true \| false, … } }` | An agent starts or finishes a turn. |
| `{ "status": "…" }` | The status line changes. Empty while agents work. |
| `{ "agents": […], "thinking": {…} }` | The roster changes. |
| `{ "chats": […], "current": "<id>" }` | A chat gets its title. |

There is no replay of missed events. A page that reconnects gets a fresh snapshot, which contains the full
history, so nothing is lost.

## Who else can call this

Nothing outside the machine: the server is bound to the loopback address. Other programs on the same
machine can, and another web page in a browser on the same machine is stopped by the measures described
in [Security](security.md#the-local-server).
