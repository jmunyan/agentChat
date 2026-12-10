# Updates

How an installed copy of Agent Chat gets new code without a new installer, what that does and does not
replace, and how to publish and test an update. Back to the [documentation index](README.md).

## What the user sees

A **Check for updates** button sits above **Setup** at the bottom left. It appears only in the installed
app.

- The app asks GitHub once at start. If there is newer code the button reads **Update available**.
- Pressing it checks again. With nothing new it reads **Up to date**.
- With something new it asks "Install it and restart now?". On yes, the app downloads the new code,
  closes and opens again, running it. This takes a few seconds.
- It refuses while agents are working, so no turn is cut off.
- If GitHub cannot be reached, the button stays and says why when pressed.

## What an update replaces

| Replaced by the Update button | Needs a new installer |
| --- | --- |
| `agent-chat.mjs`: the server, the page and the agent adapters, which is nearly all of the app | `main.js`: the window, links, the folder dialog, the loader described below |
| `codex.md` | Electron itself |
| | The icon, the app's name and version, anything in `package.json` |

The list of replaced files is `UPDATED` in `agent-chat.mjs`. A new notes file for another agent has to be
added there to be delivered.

## Where updates come from

The newest `agent-chat.mjs` and `codex.md` on the **`main` branch** of `jmunyan/agentChat` on GitHub, read
from `https://raw.githubusercontent.com/jmunyan/agentChat/main/`.

- **Publishing an update is pushing to `main`.** There is no version number to bump and nothing to build.
  Everyone who presses the button afterwards gets what is on `main` at that moment.
- **So `main` must always work.** Do unfinished work on a branch.
- **The repository has to be public.** The app reads it without signing in. While it is private, the
  check fails and the button reports that GitHub answered 404.
- GitHub serves these files through a cache, so a push can take about five minutes to be seen.

"Newer" means "different from what is running": the app compares the text of the files, ignoring line
endings. There are no version numbers involved. A copy built from code that is ahead of `main` would
therefore be offered `main` as an update; that only happens to a developer.

## How it works

Two halves, deliberately uneven. The part that cannot be updated is as small as possible.

**`main.js`, `loadChat`: chooses which copy runs.** At every start it:

1. Works out a fingerprint (SHA-256, line endings ignored) of the `agent-chat.mjs` that was installed.
2. Looks in the data folder for `update/for`. That file holds the fingerprint of the installed copy the
   download was made to replace.
3. If the two match, runs `update/agent-chat.mjs`. Otherwise deletes the `update` folder and runs the
   installed copy.
4. If the downloaded copy fails to load, deletes the `update` folder and runs the installed copy.

It also hands the chat code what it needs to update itself, as `globalThis.agentChatUpdate`: the `update`
folder's path, the fingerprint, and a function that restarts the app.

**`agent-chat.mjs`, `update`: checks and downloads.** It fetches the files, compares them with the ones it
is running from, and on request writes them to the `update` folder with the fingerprint, then asks for a
restart. Because this half is itself updated, a mistake in it can be fixed by an update.

Why the fingerprint: it makes a new installer always win. Install a newer Agent Chat over an old one and
its `agent-chat.mjs` differs from the one the download replaced, so the stale download is dropped instead
of hiding the new code.

```
<data folder>/update/
  agent-chat.mjs     the downloaded chat code
  codex.md           the downloaded notes
  for                fingerprint of the installed copy this replaces
```

## Getting back from a bad update

| Situation | What happens |
| --- | --- |
| The downloaded code will not load at all | The app drops it by itself and starts the installed copy. |
| It loads but misbehaves | Menu bar, **Updates > Go back to the installed version**. On Windows press Alt to show the menu bar. The entry exists only while a downloaded copy is running. |
| The window is unusable | Quit, delete the `update` folder in the data folder, start again. |
| In all cases | Fix `main`, then press the button again. |

## Rules for changing the code

- **New chat code must run under an old `main.js`.** Users update the chat code far more often than they
  reinstall. Anything `agent-chat.mjs` gets from the shell is reached through `globalThis` and must be
  optional, as `pickFolder` and `agentChatUpdate` are. Check that a feature still degrades sensibly when
  its hook is missing.
- **A change to `main.js` reaches nobody until they run a new installer.** Say so when sending one.
- **Keep `loadChat` boring.** It is the one piece an update cannot repair.

## Trying it without GitHub

Updates are off when the app is run from a checkout with `npm start`, since git does that job there. To
exercise them, point the app at any address that serves the two files:

```
AGENT_CHAT_UPDATE_URL=http://127.0.0.1:4397/ npm start
```

Setting `AGENT_CHAT_UPDATE_URL` turns the updater on in a checkout and replaces the GitHub address. Use a
separate `AGENT_CHAT_DATA` folder while testing, or the download lands in your real data folder. The same
variable lets a fork take updates from its own repository.

## What this trusts

An update is code that runs with the user's full access. The app accepts whatever `main` holds, over
HTTPS, with no signature of its own. Whoever can push to `main` can therefore run code on every machine
that presses the button. Protect the branch and the account accordingly. See
[Security](security.md#updates).
