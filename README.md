# Agent Chat

Agent Chat puts several AI coding assistants in one conversation about your code. You ask a question once.
Claude Code and Codex each look into your project at the same time, read each other's answers, agree or
push back, and bring you a proposal. You watch them work and step in whenever you like.

It is a desktop app for Windows and Mac. Everything runs on your own computer, using the Claude and ChatGPT
accounts you already have.

Things people use it for:

- "Checkout is slow on big carts. Where is the time going?"
- "Here is a screenshot of the bug. What is causing it?"
- "Should we move search to Postgres? Argue both sides, then recommend one."
- "Review the last three commits and tell me what you would change."

## What you need first

Agent Chat does not include the AI assistants. It runs the ones you install and sign in to yourself, so set
these up before you install it:

1. **Git.**
   Windows: install it from [git-scm.com/downloads](https://git-scm.com/downloads).
   Mac: open Terminal and run `xcode-select --install`.
2. **At least one assistant.** Two is better, since the point is that they talk to each other.
   - **Claude Code** needs a Claude subscription or API key.
     Windows: open PowerShell and run `irm https://claude.ai/install.ps1 | iex`.
     Mac: open Terminal and run `curl -fsSL https://claude.ai/install.sh | bash`.
   - **Codex** needs a ChatGPT subscription or API key.
     Follow [developers.openai.com/codex/cli](https://developers.openai.com/codex/cli).
3. **Sign in to each assistant once.** Open a terminal, type `claude`, press Enter and follow the sign-in
   steps. Do the same with `codex`. You can close the terminal afterwards; you will not need it again.
4. **A project to talk about.** Any folder that is a git repository with at least one commit.

On Windows, install Claude Code with the command above. A copy installed through npm will not be found.

## Install

You will have been given one of two files.

**Windows: `AgentChat-Setup-0.1.0.exe`**

1. Double-click it.
2. Windows says "Windows protected your PC", because the installer is not signed by a known publisher.
   Choose **More info**, then **Run anyway**.
3. It installs and opens Agent Chat. There is nothing else to click, and it does not ask for an administrator.

**Mac: `AgentChat-0.1.0.pkg`** (works on both Apple silicon and Intel Macs)

1. Double-click it. macOS refuses the first time, for the same reason. Choose **Done**.
2. Open **System Settings > Privacy & Security**, scroll down to **Security**, and choose **Open Anyway**
   next to the installer's name. On macOS 14 or earlier, Control-click the file and choose **Open** instead.
3. Follow the installer, then open **Agent Chat** from Applications.

## First start

The first time it opens, Agent Chat shows a short setup guide:

1. **The tools it found.** Git, Claude Code and Codex each get a tick or a cross. A cross comes with the
   command to install that tool. After installing one, close Agent Chat and open it again.
2. **Your name.** This is what the assistants will call you.
3. **Your project.** Choose **Choose folder…** and pick your project folder in the window that opens.

Choose **Start chatting**. You can reopen this guide later with the **Setup** button at the bottom left.

## Your first chat

Type a question in the box at the bottom and press Enter. That is all there is to it.

- Both assistants start working straight away. Their cards on the right show what each is doing as it
  happens: the files it reads, the commands it runs.
- Their replies appear in the middle. Each assistant sees the other's reply, so the next thing you often
  see is one of them agreeing with, correcting or adding to the other.
- When neither has anything more to add, the status at the top says **Waiting for you**.

Then keep going as you would with a colleague: ask a follow-up, disagree, or tell one of them to make the
change.

## Finding your way around

| Where | What it is for |
| --- | --- |
| Left | Your chats. **New chat** starts a fresh one; click an old one to pick it up where you left off. |
| Middle | The conversation, and the box where you type. |
| Right | One card per assistant, showing what it is doing right now. |

Useful to know:

- **Talk to one assistant only.** Start your message with `@Claude` or `@Codex`, or use the small arrow
  beside **Send now**.
- **Show them something.** Paste a screenshot into the message box, or use the paperclip.
- **Cut a discussion short.** Choose **Stop after this turn** at the top.
- **Change an assistant.** The pencil on its card sets which model it uses, how hard it thinks, and any
  standing instructions of your own, such as "you are the sceptical reviewer".
- **Add another.** **Add agent** puts a third or fourth assistant in the conversation.
- **Hide the right-hand panel.** Use the button at the top right.
- **New line in a message.** Shift+Enter. Enter alone sends.

## What the assistants can and cannot touch

This is the part worth reading before you start.

- **Your own files are safe.** For every chat, Agent Chat makes a separate copy of your project on its own
  branch, named `chore/agent-chat-` followed by the date and time. The assistants work only in that copy.
  The folder you gave in setup is never changed.
- **Inside that copy they do not ask permission.** They can edit files, run commands and commit, with the
  same access to your computer that you have. Codex in particular runs with no restrictions.
- **To keep something they changed,** ask one of them to commit it. The branch then shows up in your
  project like any other, ready to review and merge.
- **What they agree on is a proposal.** They are told that nothing is decided until you say so.
- **Usage counts against your own accounts.** Two assistants discussing a problem use more than one
  assistant answering it. Each person should sign in with their own account.
- **Nothing leaves your computer except what the assistants themselves send** to Anthropic and OpenAI in
  the normal course of their work. Agent Chat has no account, no server, and never sees your sign-ins.

## Getting new versions

You do not need to run the installer again for most changes. When a newer version is ready, the
**Check for updates** button at the bottom left reads **Update available**. Press it and confirm: Agent Chat
downloads the new version, closes and opens again, a few seconds in all. Your chats and settings are kept.

It will not update while assistants are working. If an update ever misbehaves, press Alt to show the menu
bar (on a Mac it is always at the top of the screen) and choose **Updates > Go back to the installed
version**.

Now and then a change needs a fresh installer, and you will be told when one does. Running it over the
old copy keeps everything.

## Closing it

Close the window. That quits Agent Chat and stops any assistant that is still working. Your chats are saved
and will be there next time.

On Windows, one exception: a command that an assistant deliberately left running in the background can
carry on until it finishes by itself.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| A cross next to a tool you have installed | Close Agent Chat and open it again. It can only find tools that were installed before it started. On Windows, make sure Claude Code was installed with the PowerShell command above. |
| "Claude failed: ..." or "Codex failed: ..." in the chat | The message quotes the assistant's own error. Usually it is not signed in, or has hit its usage limit. Open a terminal, run `claude` or `codex`, and sort it out there. |
| "... is not a folder with a git repository in it" | The folder you chose is not under git yet. In a terminal, in that folder, run `git init`, then make a first commit. |
| "... has no commits yet" | The project needs one commit before the assistants can work on it. |
| "Install Claude Code or Codex first" | Neither assistant was found. See "What you need first". |
| An assistant never replies | Look at its card on the right to see what it is doing. Some questions take minutes. **Stop after this turn** ends it. |
| The assistants go back and forth too long | They stop by themselves after ten turns between them. Use **Stop after this turn** to end sooner. |

## Where things are kept

| | Windows | Mac |
| --- | --- | --- |
| The app | `%LOCALAPPDATA%\Programs\agent-chat` | `/Applications/Agent Chat.app` |
| Your setup, chats, images and the project copies | `%LOCALAPPDATA%\AgentChat` | `~/.agent-chat` |

**To remove it:** on Windows, go to **Settings > Apps > Installed apps**, find Agent Chat and choose
**Uninstall**. On a Mac, drag Agent Chat from Applications to the Trash. Delete the second folder in the
table too if you do not want to keep your chats.

## For developers

Everything about how Agent Chat is built, configured, packaged, updated and released is in
[docs/](docs/README.md).
To run it from source:

```
npm install
npm start
```

## License

[MIT](LICENSE), copyright jmunyan: free for anyone to use, change and share. The one exception is
the Argo Industries flame used as the app's icon, which belongs to Argo Industries, LLC and is not
covered; a changed version must replace it.

Agent Chat is independent software; it is not made or endorsed by Anthropic or OpenAI.
