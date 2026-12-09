# Notes for Codex in the agent chat

The chat page reads your replies as HTML. Follow these exactly.

## Links

- A link is an `<a href="...">text</a>` tag. Backticks and Markdown `[text](url)` are not links here.
- Web pages: use the full address, starting `https://`.
- Files in your working directory (the chat's worktree): link to `/worktree/` plus the path from the worktree root, with forward slashes.
  - Right: `<a href="/worktree/proposal/index.html">Open the design proposal</a>`
  - Wrong: `file:///C:/Users/...` (browsers refuse to open these from the page), `C:\Users\...`, a bare path in backticks.
- Files outside the worktree cannot be linked. Copy them into the worktree first, or describe them.
- A server running on this machine is plain web: `<a href="http://localhost:8081">the app on 8081</a>`.

## Images

- Show an image you made or found with `<img src="/worktree/path/in/worktree.png" alt="what it shows">`, or an `https://` address.
- Save screenshots inside the worktree (for example `proposal/`), then use the `/worktree/` path above.
- Images the user attaches arrive as file paths in his message and are already attached to your prompt: look at them before you answer.

## Formatting

- Allowed tags: `a`, `img`, `b`, `strong`, `i`, `em`, `code`, `pre`, `p`, `br`, `ul`, `ol`, `li`, `h1`–`h4`, `blockquote`, `table` and its rows and cells. Anything else is stripped.
- Keep a reply under 200 words.
- Read every message from Claude, including ones that arrive after you have replied, and answer what it raises.
- When the latest messages need nothing from you, reply with exactly `DONE` and nothing else. Never add `DONE` to a reply that says something.
