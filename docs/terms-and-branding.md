# Terms and branding

What Anthropic's published terms say about using, sharing and selling a tool like this, and the rules on
names and logos. Back to the [documentation index](README.md).

> This is a reading of public pages as they stood on **9 December 2026**, written by the project and not
> by a lawyer. Terms change. Before charging for Agent Chat, read the pages again and get an answer from
> Anthropic in writing. **OpenAI's terms for Codex have not been read at all.**

## The question

Agent Chat starts the official Claude Code program on the user's own machine, in its documented headless
mode, using whatever login the user gave it. Is that something its author may use, give to a colleague, or
sell?

## The answer in one table

| Use | Reading |
| --- | --- |
| The author using it | Fine. |
| A colleague trying it | Low risk, provided they sign in with their own account. Sharing an account is prohibited. |
| Selling it | Not clearly permitted as it works today. No page forbids it by name, and none allows it by name. Ask Anthropic first. |
| Naming and logos | Plain statements of fact are allowed. Anthropic's names and logos in a product's name, logo or marketing are not. |

There is no general "personal use only" rule, and the code belongs to its author. What Anthropic regulates
is how a product connects to Claude.

## What the pages say

### In favour

From Anthropic's legal page for Claude Code:

- Nothing there stops an end user from signing in to the **unmodified** Claude Code program with their own
  subscription, including where someone else's platform runs it.
- Running Claude Code inside a product is allowed under the Commercial Terms, on conditions: the program
  is not modified; no built-in way of signing in is removed or restricted; the product does not pay for,
  resell or sit between the user and their usage; each end user signs in with their own API key,
  subscription or cloud-provider credential.

Agent Chat meets each of those conditions as built. It runs the stock program, touches no sign-in, and
pays for nobody's usage. See [Security](security.md#sign-ins-and-accounts).

From Anthropic's support article on using the Agent SDK with a Claude plan (updated 30 October 2026):
headless use and use through other applications, when signed in with a plan, count against that plan's
ordinary limits. So Anthropic expects this kind of use to happen on subscriptions.

### Against

From the same legal page:

- Developers building products that work with Claude are told they "should use API key authentication".
- Subscription sign-in is described as meant for ordinary use of Claude Code and Anthropic's own apps.
- Third-party developers may not offer Claude.ai sign-in in their own applications, nor collect, store or
  pass along those credentials. Agent Chat does none of this, but it shows where Anthropic's concern lies.
- The limits advertised for subscription plans assume ordinary use by one person.
- Anthropic may enforce these rules without notice.

From the Consumer Terms, which cover Free, Pro and Max plans (effective 8 October 2025):

- Using the services through automated means is barred, except with an API key or where Anthropic
  explicitly allows it.
- Reselling the services is barred.
- Sharing an account or its login with anyone else is barred.

### Not addressed

No page names the exact case: a separate program that only starts the stock Claude Code program on the
user's machine and reads its output. Anthropic's legal page asks people with questions about which ways of
signing in are permitted for their case to contact its sales team.

## If it is to be sold

The route with the least doubt:

1. Agree to Anthropic's **Commercial Terms**, which expressly allow using the services to power products
   offered to one's own customers (effective 17 June 2025).
2. Have customers use their **own API key** with Claude Code, rather than a personal subscription.
   Claude Code supports this already; Agent Chat needs no change, since it never handles the login.
3. Tell customers, as the Commercial Terms require, not to rely on the assistants' factual claims without
   checking them.
4. Get Anthropic's **written confirmation** that a program which starts the unmodified Claude Code binary,
   with each customer's own credentials, is acceptable.
5. Read **OpenAI's** terms for Codex and do the same there.
6. Replace the agent icons (see below).

## Names and logos

What Anthropic's pages allow and forbid:

| Allowed | Not allowed |
| --- | --- |
| Saying in plain text that the product runs Claude Code | "Claude Code" or "Anthropic" in the product's, a feature's or the company's name |
| "Powered by Claude", for a product with its own name | Anthropic's logos, or look-alikes, in the product or its own logo |
| The product keeping its own identity | Anything that suggests Anthropic built, endorses or partners with it |
| | Visual elements that imitate Claude Code |

Anthropic's general trademark guidelines (effective 1 August 2024) add that its marks may be used only
where it has specifically agreed.

### How this repository stands

- **The name "Agent Chat"** uses nobody's mark.
- **The app's own icon** is the Argo Industries flame, which belongs to Argo Industries, LLC. The code is
  released under the MIT license, but `LICENSE` leaves the flame and the Argo Industries name out of it:
  unmodified copies may carry them, and a changed version must remove or replace them.
- **Agent names** such as Claude and Codex are labels the user can change, and state which tool an agent
  runs.
- **The agent icons inside the app are a problem.** `SPARK` and `BLOSSOM` in `agent-chat.mjs` are drawn by
  hand but imitate the Claude and Codex marks. They are acceptable for private use. Replace them with
  neutral shapes before the app is sold or shown publicly.
- **The promo page** already avoids this: it uses plain coloured dots, and its footer says that Agent Chat
  is independent and that neither company made or endorses it.

## Sources

Read on 9 December 2026.

- [Claude Code: legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)
- [Anthropic Consumer Terms of Service](https://www.anthropic.com/legal/consumer-terms)
- [Anthropic Commercial Terms of Service](https://www.anthropic.com/legal/commercial-terms)
- [Use the Claude Agent SDK with your Claude plan](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)
- [Claude Agent SDK overview, branding guidelines](https://code.claude.com/docs/en/agent-sdk/overview)
- [Anthropic trademark guidelines](https://www.anthropic.com/legal/trademark-guidelines)

Not read: Anthropic's Usage Policy and Service Specific Terms, which both sets of terms include by
reference, and anything from OpenAI.
