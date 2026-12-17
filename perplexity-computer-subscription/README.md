# Perplexity Computer (Subscription) for Buzz

Use Perplexity Computer as a Buzz agent, signed in with your own Perplexity
account (Pro or Max). Pick a different model for each Buzz agent, so for
example `@Perplexity-Sonnet`, `@Perplexity-Grok`, and `@Perplexity-GPT` can
cross-check each other in one thread.

## How it works

- This talks to Perplexity's **official Computer MCP server**
  (`https://www.perplexity.ai/rest/computer/mcp`) through the local
  `mcp-remote` bridge, which `npx` fetches on first use.
- Sign-in is Perplexity's OAuth flow in your browser. **No API key** is used
  (the server rejects API keys) and **no browser cookies are read or copied**.
  OAuth tokens are stored by `mcp-remote` under `%USERPROFILE%\.mcp-auth`.
- The model picker is filled from the server's `models_list` tool, which
  returns only the modes and models your account is allowed to use, based on
  your plan and region. New models appear without a plugin update.
- Each turn calls `call_perplexity_computer` with your chosen `model` and
  `effort` (or a `mode`: light, standard, high, ultra). Follow-ups reuse the
  Perplexity `thread_id` saved per Buzz thread or channel, and switching the
  model in settings switches the thread's model on the next message.
- If a task runs past the server's roughly two-minute wait, the plugin polls
  `read_thread` instead of re-sending your message, up to the reply wait you
  set (default 600 seconds).

## Important differences from Perplexity Search

- This is **Perplexity Computer**, the agent product, not the Search answer
  engine. The models offered are the Computer models for your account, which
  can differ from the Search model picker.
- Usage is billed against your Perplexity account's **Computer credits**.
  Included plan usage applies first; heavy use can spend credits. The
  connection test shows remaining usage and spends nothing.
- Computer cannot call Buzz tools through this bridge. Buzz sends the prompt
  and posts the returned text as the agent reply. Buzz attachments are not
  forwarded.
- If Computer asks a question or needs an approval or sign-in mid-task, the
  reply in Buzz says so; finish that step in Perplexity, then send a
  follow-up in Buzz to continue the same thread.

## Requirements

1. Windows 11 and the Buzz desktop app.
2. Node.js 20+ on `PATH` (`node --version`), which provides `npx`.
3. A Perplexity account with Computer access (Pro or Max).

## Install

1. Put this folder where you keep the other harnesses, for example
   `%USERPROFILE%\buzz-subscription-harnesses\perplexity-computer-subscription`.
2. Optional local check (uses a mock server, no account, no credits):
   ```powershell
   cd "$env:USERPROFILE\buzz-subscription-harnesses\perplexity-computer-subscription"
   node --check plugin.js
   node verify.mjs
   ```
3. In Buzz, open **Settings > Plugins > Manage plugins**, click **Add**, use
   **Browse** under **Add from folder**, and select this folder.
4. Review the declared host access (one fixed PowerShell launcher that runs
   the embedded Node runner) and click **Install plugin**.
5. Open the plugin card in **Settings** and click
   **Test Perplexity connection**. A browser window opens: sign in to
   Perplexity and approve access. The test then lists the models your
   account can use and your remaining usage.
6. Open **Agents**, create an agent, choose
   **Perplexity Computer (Subscription)**, and pick its model or mode.
   Repeat with a different model for each agent you want.

## Notes

- Prompts travel to the local runner as a UTF-8 JSON envelope on stdin and a
  temporary file, never on a command line, so quotes, `$()`, and Unicode in
  prompts stay inert data. `verify.mjs` checks this with a hostile prompt.
- To sign out or switch accounts, delete `%USERPROFILE%\.mcp-auth` and run
  the connection test again.
- Perplexity's terms govern use of your account. This plugin uses the
  integration Perplexity publishes for MCP clients; it does not automate the
  Perplexity website or extract session cookies.
