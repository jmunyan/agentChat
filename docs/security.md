# Security

What Agent Chat trusts, what it does not, and what protects the user. Read this before sharing the app
with someone or changing anything in the server or the window.
Back to the [documentation index](README.md).

## The short version

- The agents are powerful on purpose. They run commands and edit files without asking, as the user.
  The protection is **where** they work (a separate working copy), not **what** they may do.
- Everything the agents write is treated as untrusted when it is shown.
- The local server accepts requests only from the app's own page.
- Agent Chat never sees, stores or forwards a sign-in.

## What the agents are allowed to do

| | Claude Code | Codex |
| --- | --- | --- |
| Asks before acting | No (`--permission-mode auto`) | No |
| Sandbox | Claude Code's own rules for auto mode | None (`sandbox_mode=danger-full-access`) |
| Where it starts | The chat's working copy | The chat's working copy |
| What it can reach | Anything the user's account can | Anything the user's account can |

The working copy keeps the agents out of the user's own checkout by default. It is not a wall: an agent
can still read or change other files on the machine, use the network, and push to remotes the user can
push to. Anyone given the app should be told this plainly. The first-run guide and the README both say so.

Agents are also told, in their rules, that what they agree on is a proposal and not a decision. That is an
instruction, not an enforcement.

## Sign-ins and accounts

Agent Chat starts the user's installed `claude` and `codex` programs and lets them use whatever login they
already hold. It has no login screen, reads no token or key, and sends nothing anywhere itself. The only
network traffic is what those tools produce.

This is also what keeps it on the right side of Anthropic's rules about credentials; see
[Terms and branding](terms-and-branding.md).

## The local server

The server holds the power to make agents run commands, so the question is who can send it a request.

| Threat | Protection | In the code |
| --- | --- | --- |
| Another machine on the network | The server listens on `127.0.0.1` only. | `listen(PORT, '127.0.0.1')` |
| A web page using DNS rebinding to reach it under another name | Requests whose `Host` is not `127.0.0.1:<port>` or `localhost:<port>` get `403`. | `okHost` |
| A web page in the user's browser posting to it | Every `POST` needs a JSON or image content type. A page on another site cannot send those without a CORS preflight, and the server never answers one. | The `Content-Type` checks on the `POST` routes |
| A web page reading its answers | No CORS headers are ever sent, so a browser will not let another site read a response. | Absence of any `Access-Control-*` header |
| Reading files outside the working copy through `/worktree/` | The path is resolved and must stay inside the working copy. | The `/worktree/` route |
| Reading arbitrary files through `/attachments/` | The name must match the server's own naming pattern, which has no path separators. | `IMAGE_NAME` |
| Filling the disk through uploads | 20 MB per image; images only. | The `/upload` route |

Not protected against: other programs already running as the same user on the same machine. They can call
the server, and could do worse without it.

## What agents write is untrusted

A reply can contain anything, including text copied from a web page the agent read. Before a reply is
shown, the page's `clean` function:

- keeps only a short list of formatting tags (links, images, bold, italic, code, lists, headings, quotes,
  tables and a few others) and removes every other tag while keeping its text;
- removes scripts, styles, frames, forms, inputs and similar elements entirely, text included;
- strips SVG and MathML down to their text. `DROP` lists them, but the browser reports their tag names in
  lower case, so they are caught by the rule above instead. The result is still inert;
- strips every attribute except `href` on links, `src` and `alt` on images, and `start` on numbered lists;
- allows links only to `http`, `https`, `mailto`, `/attachments/` and `/worktree/`; any other link keeps
  its text and loses its address;
- allows images only from `http`, `https`, `/attachments/` and `/worktree/`; any other image is removed;
- makes every link open in a new window with `rel="noopener noreferrer"`.

The user's own messages go through the same cleaner.

**Files an agent made** and linked to are served from `/worktree/` with
`Content-Security-Policy: sandbox allow-scripts`. A page served that way has no origin of its own, so its
scripts can run but cannot call the chat server or read anything belonging to the chat.

A known gap: an image with an `https` address is fetched when the message is shown, so a reply can cause
one request to an address of the agent's choosing.

## The desktop window

`main.js` creates the window with Electron's defaults, which are the safe ones: the page has no access to
Node, runs sandboxed, and there is no preload script. On top of that:

- the main window cannot be navigated away from the chat's own address;
- a link to the chat's own files or images opens in a new window of the app;
- any other link opens in the user's browser, and only if it is `http`, `https` or `mailto`;
- everything else is refused.

Keep it that way. The one thing the page needs from the app, the folder dialog in the setup guide, goes
through the server instead (`POST /pick`), and gives back nothing but a path the user chose. If the page
ever needs more, add one narrow function in the same way, or through a preload script, rather than turning
on Node access.

## Updates

The Update button downloads `agent-chat.mjs` and `codex.md` from the `main` branch of the project's
GitHub repository and runs them from then on. That code has the user's full access, like the rest of the
app.

- The download is over HTTPS from `raw.githubusercontent.com`. There is no signature beyond that.
- Anyone who can push to `main` can run code on every machine that presses the button. Keep the list of
  people with write access short, protect the branch, and use two-factor sign-in on the account.
- Nothing is downloaded without the user pressing the button and confirming. The check at start only
  compares; it changes nothing.
- The address can be changed only through an environment variable on the user's own machine.
- A download that will not load is discarded, and the menu offers a way back to the installed copy. See
  [Updates](updates.md#getting-back-from-a-bad-update).

## The installers

Neither installer is signed. Windows shows an unknown-publisher warning and macOS refuses to open the
package until the user approves it in System Settings. The Mac app is signed ad hoc, which lets it run on
Apple silicon but identifies nobody.

So the installers prove nothing about where they came from. Send them over a channel the recipient
already trusts. What signing would take is in
[Building and releasing](building-and-releasing.md#signing).

The Electron runtime inside the app is whatever version `package-lock.json` pins. It only ever loads the
local page and files from the working copy, which limits what an out-of-date runtime exposes, but it
should still be updated with each release.

## Saved data

Chats, attached images and settings are plain files in the data folder, readable by the user's account
and anything running as it. Nothing is encrypted and nothing is sent anywhere. See
[Data and configuration](data-and-configuration.md).
