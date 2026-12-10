# Agents

How each assistant is started, what it is told, how its output becomes what the user sees, and how to add
a new kind. Back to the [documentation index](README.md).

## Two ideas: kinds and agents

- A **kind** is a command-line tool Agent Chat knows how to run. There are two: `claude` and `codex`.
  Kinds are code, in `KINDS` in `agent-chat.mjs`.
- An **agent** is a member of the chat: a name, a kind, and settings. Agents are data, kept in
  `agents.json` and edited from the right-hand panel. Several agents can share a kind, for example two
  Claude agents with different instructions.

The first roster is one agent of each kind, named Claude and Codex. During first-run setup, an agent whose
tool is not installed is left out.

## The kinds

| | `claude` | `codex` |
| --- | --- | --- |
| Tool | Claude Code | Codex CLI |
| Effort levels offered | low, medium, high, xhigh, max | minimal, low, medium, high, xhigh |
| Model names suggested | fable, opus, sonnet, haiku, and the four full `claude-…` ids | gpt-6.2-astra |
| Started through a shell | No | Only on Windows, where `codex` is a `.cmd` file |
| Session id | Chosen by Agent Chat before the first turn | Reported by Codex in its first event |

Model names are suggestions in a drop-down. The model field accepts any text made of letters, digits and
`. _ - : [ ]`, up to 60 characters, and passes it to the tool unchanged. An empty model or effort means the
tool's own default.

### How Claude Code is run

```
claude -p --permission-mode auto --settings {"autoMemoryEnabled":false} --add-dir <attachments folder>
       --output-format stream-json --verbose [--model <model>] [--effort <effort>]
       --session-id <id>        on the first turn
       --resume <id>            on later turns
```

The prompt is written to the tool's standard input. `--add-dir` lets it read attached images.
`--permission-mode auto` means it does not stop to ask before acting. The `--settings` value turns Claude
Code's automatic memory off for these sessions.

One run can produce more than one reply. If Claude Code starts a background job, it waits for the job and
then takes another turn by itself, and each result is posted as it arrives.

### How Codex is run

```
codex exec --json [-m <model>] [-c model_reasoning_effort=<effort>] -c sandbox_mode=danger-full-access
           [--image=<path> ...] -                         on the first turn
codex exec resume --json <same options> <session id> -    on later turns
```

The trailing `-` makes Codex read the prompt from standard input. Model and effort are passed on every
turn, because a resumed session would otherwise keep its old ones. `sandbox_mode=danger-full-access` means
no sandbox. Attached images are passed with `--image`.

Codex sends its text in pieces. They are collected and posted as one reply when the run ends.

## From tool output to what the user sees

Both tools print one JSON object per line. `run` parses each line and hands it to the kind's `ask`, which
calls one of three things: `io.activity` (a line on the agent's card), `io.reply` (a message in the chat),
or `io.error` (collected and reported in a System message when the turn ends).

| Claude Code event | Becomes |
| --- | --- |
| `assistant` with a tool call | Activity: the tool's name and its command, file, pattern, URL or description |
| `assistant` with text | Activity: `says: …` |
| `system` / `task_started` | Activity: `started a background job` |
| `system` / `task_notification` | Activity: `a background job finished` |
| `result` | A reply, or an error if the result is marked as one |

| Codex event | Becomes |
| --- | --- |
| `thread.started` | Remembers the session id |
| `error`, `turn.failed` | An error |
| `item.started`, a command | Activity: `$ <command>` |
| `item.completed`, a message | Part of the reply, and activity: `says: …` |
| `item.completed`, a command that failed | Activity: `exit <code>: <command>` |
| `item.completed`, reasoning | Activity: `thinking: …` |
| `item.completed`, a file change | Activity: `edited <paths>` |
| `item.completed`, a web search | Activity: `search: <query>` |
| `item.completed`, an MCP tool call | Activity: `<server>.<tool>` |

Activity lines are trimmed to 400 characters. The last 300 per agent are kept, in memory only: they are
not saved and are cleared when the user switches chat.

If a tool exits with a non-zero code, `run` fails with the last 800 characters of its error output. The
chat then shows `<Name> failed: …`, using the errors the tool reported as events if there were any.

## What every agent is told

Before an agent's first turn in a chat, its prompt starts with the shared rules (`rules0`). In short:

- who it is, who else is in the chat, and which repository it is in; read `AGENTS.md` first if there is one;
- reply in under 200 words;
- what the agents agree on is a proposal for the user, never a decision;
- everyone works at once and sees each reply as it is written, so do not repeat others;
- `@Name` from the user limits a message to the agents named; an agent can write `@Name` to bring one in;
- replies may use simple HTML; attached images arrive as file paths;
- when nothing more is needed, reply with exactly `DONE`.

After the shared rules come the user's own instructions for that agent, if any, and then the agent's notes
file, if there is one.

The rules are sent again, marked as replacing the earlier ones, whenever any of these change:
`RULES_VERSION`, the list of agent names, or that agent's instructions. **Bump `RULES_VERSION` whenever
you edit the rules text**, or agents in existing chats will keep the old rules.

### Notes files

If a file named `<agent name in lower case>.md` sits beside `agent-chat.mjs`, its contents are sent after
the rules. `codex.md` is the one that ships: it tells an agent named Codex how to write links and images
in the HTML that the page shows. Notes belong to a name, not a kind, and
are part of the program, not of the user's data.

## Sessions

Each chat keeps one session per agent name, in the chat's saved file: the kind, the tool's session id,
whether it has started, and which version of the rules it has seen. Reopening a chat resumes each agent
where it left off. If an agent is removed and its name is later given to an agent of another kind, a fresh
session is started (`sessFor`).

## Changing the roster

`editAgents` handles the three changes the page can ask for, and refuses with a message when:

- the name is not a letter followed by up to 19 letters, digits, `_` or `-`, or is `System`, or is the
  user's own name, or is taken (case is ignored);
- the kind, the effort, the colour (`#rrggbb`) or the model text is not valid;
- the instructions are longer than 8000 characters;
- the agent to remove is working at that moment.

A name and a kind cannot be changed once an agent exists. New agents get the first unused colour from
`PALETTE`.

## Adding a new kind

1. Add an entry to `KINDS` with `icon` (an inline SVG that uses `currentColor`), `efforts`, `models`, and
   `async ask(a, ss, prompt, images, io)`.
2. In `ask`, build the tool's arguments from `a.model` and `a.effort`, use `ss.id` and `ss.started` to
   decide between starting and resuming, and call `run(command, args, prompt, needsShell, onEvent)`.
3. In `onEvent`, set `ss.id` and `ss.started` when the tool reports its session, and map its events to
   `io.activity`, `io.reply` and `io.error`.
4. Add the tool to `checks` and to the list in `openSetup` so the setup guide looks for it, and to the
   check in `setup` that at least one tool is installed.

The tool must be able to take a prompt on standard input, print machine-readable events, and resume a
session by id. Nothing else in the file needs to know about the new kind: the page reads the list of kinds
from the server.
