# Known limits

What does not work, what was left simple on purpose, and what has not been tested. Each entry says what a
user would notice and what fixing it would take. Back to the [documentation index](README.md).

Limits marked in the code carry a `ponytail:` comment at the place they apply.

## Things a user can run into

| Limit | What the user notices | What fixing it takes |
| --- | --- | --- |
| **Background commands can outlive the app on Windows.** | A command an agent deliberately left running in the background keeps going after the window is closed, until it finishes. | A Windows job object that ends everything with the app. Node cannot create one without native code. |
| **Claude Code installed through npm is not found on Windows.** | A cross next to Claude Code in the setup guide although it is installed. | Starting `claude` through a shell on Windows, and quoting its arguments safely. The native installer avoids the problem. |
| **Whether a tool is signed in is not checked.** | Setup shows a tick, then the first message fails with the tool's own error. | Asking each tool for its login state, if it offers a way. |
| **Run in a browser, the project path has to be typed.** | Only when started with `node agent-chat.mjs`. The desktop app has a folder dialog. | Nothing practical: a web page cannot learn a folder's path. |
| **Chats cannot be deleted from the app, and working copies pile up.** | The chat list and the data folder only grow. Each chat holds a full checkout of the repository. | A delete action that removes the chat's files, its working copy and its branch. |
| **Only one chat is live at a time.** | Switching chats is refused while agents are working. | Per-chat state where there is now one set of globals. |
| **A turn cut short by closing the app is not resumed by itself, and can be dropped.** | After reopening, the agent picks up the interrupted message only when the user next writes to it. If another agent replied while the interrupted one was still working, it may not pick it up at all; ask again. See [Architecture](architecture.md#shutting-down). | Saving an agent's messages as "in progress" until its turn succeeds, and restarting agents with unfinished work when a chat is opened. |
| **Activity is not saved.** | The cards on the right are empty after a restart or a change of chat. | Writing activity to the chat's file. |
| **The port is not chosen automatically.** | If another program holds port 4321, the app's window shows that program, or nothing. `PORT` can move it by hand. | Choosing a free port at start and passing it to the window. |
| **Model names are a hand-kept list.** | New models are missing from the drop-down, though any name can still be typed. | Nothing practical; update `KINDS` when models change. |
| **Updates cover the chat code only.** | A change to the window shell, Electron or the icon still needs a new installer. See [Updates](updates.md#what-an-update-replaces). | electron-builder's updater, plus signing on the Mac. |
| **Updates follow `main` with no versions.** | Whatever is on `main` reaches every user who presses the button, including a mistake. There is no changelog and no way to pick an older version, only to go back to the installed one. | Reading from tagged releases instead of the branch. |
| **Installers are unsigned.** | A warning on Windows; a refusal and a trip to System Settings on a Mac. | Certificates; see [Building and releasing](building-and-releasing.md#signing). |
| **Windows on ARM and Linux have no installer.** | The Windows installer is x64 only. Linux users run from source. | More targets in `package.json` and jobs in the workflow. |

## Things about the code

| Limit | Detail |
| --- | --- |
| **Updates are not signed.** | The app trusts whatever `main` holds on GitHub. See [Security](security.md#updates). |
| **No automated tests of the chat logic.** | The workflow checks that the installed app starts, shows its page and stops. Turn-taking, mentions and the HTML cleaner are tested by hand only. |
| **The agent icons imitate brand marks.** | `SPARK` and `BLOSSOM` must be replaced before the app is sold or shown publicly. See [Terms and branding](terms-and-branding.md#how-this-repository-stands). |
| **A notes file can be picked up by accident.** | Notes are any `<agent name>.md` beside `agent-chat.mjs`. Run from source, an agent named "Readme" would be sent `README.md`. Installed copies ship only `codex.md`. |
| **Remote images in replies are fetched.** | A reply with an `https` image causes a request to that address when shown. See [Security](security.md#what-agents-write-is-untrusted). |
| **The page's script is dense.** | It lives in one template string inside `agent-chat.mjs`, on long lines, with no build step or type checks. Backslashes in it must be doubled. |
| **Figures on the promo page are typed by hand.** | The line count in particular will drift. |
| **`agent_chat.md` in `.gitignore` is a leftover.** | Nothing writes that file any more. |
| **GitHub's actions print a deprecation warning.** | `actions/checkout@v4`, `setup-node@v4` and `upload-artifact@v4` target an old Node version. Harmless today; move to newer major versions when convenient. |

## What has not been tested

| Not tested | What was tested instead |
| --- | --- |
| The Mac installer on a real person's Mac, including the approval step in System Settings. | Installed and run on GitHub's Mac machine, where a package installed from the command line skips that step. |
| Closing the window with the mouse on a Mac. | Asking the app to quit, on GitHub's Mac machine. Closing the window was tested on Windows. |
| A real conversation with agents on a Mac. | Real conversations on Windows only. On the Mac, the app was checked to start, serve its page and find git. |
| Finding `claude` and `codex` on a Mac when the user's shell is not zsh or bash. | The `PATH` lookup assumes a shell that prints `PATH` separated by colons. A few usual folders are always added as well. |
| An Intel Mac. | The app was confirmed to contain both processor types. It was run only on Apple silicon. |
| The app's icon as it appears in the Start menu, taskbar, Dock and Launchpad. | That the installed shortcuts and the app bundle point at the icon files, and that macOS can read the Mac one. |
| OpenAI's terms for Codex. | Anthropic's terms only. |
