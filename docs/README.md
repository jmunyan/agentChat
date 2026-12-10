# Agent Chat documentation

The [README](../README.md) at the top of the repository is for someone using Agent Chat for the first time.
These pages are for whoever maintains, changes, builds or sells it.

## Where to look

| If you want to know | Read |
| --- | --- |
| What every file and folder in the repository is | [Repository map](repository-map.md) |
| How the pieces fit together and what happens when you send a message | [Architecture](architecture.md) |
| How each assistant is started, what it is told, and how to add a new kind | [Agents](agents.md) |
| Where data is saved, what each saved file contains, and which settings exist | [Data and configuration](data-and-configuration.md) |
| Every request the page makes to the local server, and every event it gets back | [HTTP API](http-api.md) |
| What protects the user, and what the assistants are allowed to do | [Security](security.md) |
| How the installers are built, tested and released, and where the icon comes from | [Building and releasing](building-and-releasing.md) |
| What Anthropic's terms say about selling or sharing it, and the branding rules | [Terms and branding](terms-and-branding.md) |
| How an installed copy gets new code without a new installer, and how to publish an update | [Updates](updates.md) |
| What is known not to work, or was left simple on purpose | [Known limits](known-limits.md) |

## Suggested reading order

New to the code: [Repository map](repository-map.md), then [Architecture](architecture.md), then
[Agents](agents.md). Those three explain nearly everything in `agent-chat.mjs`.

About to ship a new version: [Updates](updates.md), [Building and releasing](building-and-releasing.md), then
[Known limits](known-limits.md).

About to share it outside the team, or charge for it: [Terms and branding](terms-and-branding.md), then
[Security](security.md).

## Conventions in these pages

- "The user" is the person at the keyboard. "An agent" is one assistant in the chat, such as Claude or Codex.
- "The data folder" is where Agent Chat saves things. Its location depends on how the app was started;
  see [Data and configuration](data-and-configuration.md).
- Code is referred to by file and by the name of the function or section, not by line number, so the pages
  stay right as the code moves.
- Each page says at the top what it covers. If a fact belongs to another page, it links there rather than
  repeating it.
