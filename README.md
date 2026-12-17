# Buzz Subscription Harnesses (Windows 11)

Let the AI models you already use cross-check each other in one Buzz thread, so a confident wrong answer gets caught.

## Why I built this

- **Problem:** In high-stakes regulatory Q&A, one model can answer fluently, confidently and wrong, with a plausible citation. I was running hard questions through several models by hand and merging the answers. It worked, but it took hours.
- **Who it's for:** Me first, on my personal projects Ask Regs and the SOR calculator, then anyone already using more than one AI model who needs answers they can check.
- **Why build it:** Compare tools existed (side-by-side chat apps), but nothing I found ran the tools I already use as working agents that hand off and check each other in one thread.
- **What it can do:** Surface disagreements, catch fabricated citations, cut copy-paste, and give each model a defined role.
- **What it can't do:** Guarantee correctness, replace reading the regulation or a human reviewer, or catch a misreading every model shares. Windows 11 only. Each provider's terms apply.
- **Status:** Working on my Windows 11 machine with Claude, ChatGPT, Cursor (Composer, Grok, Gemini Argon), and an unofficial Muse bridge in Buzz. The accuracy benefit is still a hypothesis: the evaluation below has not been run.
- **Next:** Run my Ask Regs/SOR golden questions single-model vs. cross-check and publish the results, including if there's no difference. See [`docs/ASK-REGS-SOR-USE-CASE.md`](docs/ASK-REGS-SOR-USE-CASE.md) and [`DECISIONS.md`](DECISIONS.md).

![Buzz Subscription Harnesses Overview](./assets/overview.svg)

## Overview

Each folder registers a custom Agent Builder harness in Buzz. Claude Code and Cursor drive the vendors' official, already-signed-in CLIs with per-turn Buzz MCP bridges. Muse is different: it uses the independent, unofficial `muse-cli` project and does **not** receive Buzz tools.

- **No API keys required or used** — environment variables (`ANTHROPIC_API_KEY`, `CURSOR_API_KEY`) are explicitly stripped from every child process so they can never override your subscription login.
- **Credential boundaries** — no plugin prints or returns credential values. Claude/Cursor do not read credential stores. Muse necessarily relies on `muse-cli`'s separately approved browser-cookie export under the current Windows profile.
- **Windows 11 batch & command-line safe** — prompts and MCP configurations travel through UTF-8 stdin JSON envelopes and temporary UTF-8 (no-BOM) files with sentinel replacement, bypassing Windows `.cmd` quoting bugs and the 32 KiB command-line limit (verified with >100 KB hostile Unicode prompts).
- **Conversation continuity and cancellation** — all harnesses preserve a session per Buzz thread or channel, and Buzz **Stop** kills the local CLI process.
- **Tool access is harness-specific** — Claude and Cursor can receive least-privilege per-turn Buzz MCP tools. Muse cannot call Buzz MCP tools or receive Buzz attachments through this bridge.

## Live in Buzz — All Harnesses Active Together

ChatGPT Codex runs via Buzz's built-in Goose harness and Claude via Buzz's built-in Claude harness; this repo adds Claude Code (Subscription), Cursor Agent (Subscription)—serving Composer, Grok and Gemini Argon—and the unofficial Muse Personal Agent bridge.

<p align="center">
  <img src="./assets/active-harnesses.png" alt="All subscription harnesses active and responding in Buzz" width="550" />
</p>

## Table of Harnesses

| Folder | Buzz Harness Name | CLI / bridge | Models Served | Authentication boundary | One-Shot Prompt |
|---|---|---|---|---|---|
| [`claude-code-subscription/`](./claude-code-subscription/) | **Claude Code (Subscription)** | `claude` (`claude.exe` / `claude.cmd`) | Sonnet, Opus, Fable, Haiku (`claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`) | Subscription login; strips `ANTHROPIC_API_KEY` | [`ONE-SHOT-PROMPT.md`](./claude-code-subscription/ONE-SHOT-PROMPT.md) |
| [`cursor-agent-subscription/`](./cursor-agent-subscription/) | **Cursor Agent (Subscription)** | `cursor-agent` (`cursor-agent.cmd` / `agent.cmd`) | Every model your Cursor plan lists in `cursor-agent models`, read when the plugin starts, so new models appear without an update. Tested in Buzz: **Composer 2.5**, **Grok 4.7**, **Gemini 4 Argon** | Subscription login; strips `CURSOR_API_KEY` | [`ONE-SHOT-PROMPT.md`](./cursor-agent-subscription/ONE-SHOT-PROMPT.md) |
| [`muse-personal-subscription/`](./muse-personal-subscription/) | **Muse Personal Agent (Unofficial)** | Independent `muse-cli` | The personal Muse agent attached to the exported Muse account session | None; uses a separately approved browser-cookie export | [`ONE-SHOT-PROMPT.md`](./muse-personal-subscription/ONE-SHOT-PROMPT.md) |

> **Gemini:** Gemini 4 Argon is available through the Cursor Agent (Subscription) plugin; for direct Gemini use, Google recommends an AI Studio or Gemini Enterprise API key. (See [`DECISIONS.md`](DECISIONS.md) D4 & D5 on why the experimental Antigravity CLI plugin was removed).

## Requirements

1. **OS & App:** Windows 11 and the [Buzz desktop app](https://github.com/block/buzz-app).
2. **Node.js:** Node.js `v20+` (verified on `v24.x`) on `PATH` to run local verification scripts (`verify.mjs`, `verify-large-prompt.mjs`).
3. **Official CLIs installed and signed in with your own subscription:**
   - **Claude Code:** Install via Anthropic's official Windows installer, run `claude` once, and select **Claude account with subscription**.
   - **Cursor Agent:** Install the official Cursor Agent CLI, run `cursor-agent login`, and verify with `cursor-agent status`. For agents in `default`, `plan`, or `ask` permission mode, add `{ "permissions": { "allow": ["Mcp(plugin-buzz-*-buzz:*)"], "deny": [] } }` to `<working folder>\.cursor\cli.json` (for example `%USERPROFILE%\.buzz\.cursor\cli.json`) so headless Cursor permits Buzz MCP tools without interactive approval.
   - **Muse (unofficial):** Review the independent [`muse-cli`](https://github.com/nikships/muse-cli) project and Muse's current terms. Run `muse-personal-subscription\setup-windows.ps1`, then explicitly approve its browser-cookie export. The native Muse Windows-app login alone is not reusable.

```powershell
# Verify CLIs are on PATH
claude --version
cursor-agent --version
cursor-agent status
muse-cli status
```

## Quick Start: Install Any Plugin in Buzz

1. Clone this repository into `%USERPROFILE%\buzz-subscription-harnesses`:
   ```powershell
   git clone https://github.com/tirath5u/buzz-subscription-harnesses.git "$env:USERPROFILE\buzz-subscription-harnesses"
   ```
2. Run the local safety and large-prompt verification suite in each harness folder:
   ```powershell
   cd "$env:USERPROFILE\buzz-subscription-harnesses\claude-code-subscription"
   node --check plugin.js; node verify.mjs; node verify-large-prompt.mjs

   cd "$env:USERPROFILE\buzz-subscription-harnesses\cursor-agent-subscription"
   node --check plugin.js; node verify.mjs; node verify-large-prompt.mjs

   cd "$env:USERPROFILE\buzz-subscription-harnesses\muse-personal-subscription"
   node --check plugin.js; node verify.mjs; node verify-large-prompt.mjs
   ```
   For Muse, review its warning and complete the explicit setup flow before installation:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1
   ```
3. In Buzz, open **Settings > Plugins > Manage plugins**.
4. Click **Add**, and under **Add from folder** click **Browse** (always use **Browse** rather than drag-and-drop so Buzz retains the folder path for reloads).
5. Select the harness folder you want to install:
   - `%USERPROFILE%\buzz-subscription-harnesses\claude-code-subscription`
   - `%USERPROFILE%\buzz-subscription-harnesses\cursor-agent-subscription`
   - `%USERPROFILE%\buzz-subscription-harnesses\muse-personal-subscription`
6. Review the declared host access and click **Install plugin**. Claude/Cursor request loopback MCP access; Muse declares only its fixed local PowerShell launcher.
7. Open the plugin's card in **Settings** and run its subscription or connection test.
8. Open **Agents**, create an agent, and choose the installed harness (for example `@Cursor`, `@Grok`, `@Cursor-Argon`, or `@Muse`).

## One-Shot Prompts (Build From Scratch in Buzz)

Want your own Buzz agent to build, test, install, and verify any of these harnesses from scratch on Windows 11? Copy and paste the self-contained prompt from:

- [`claude-code-subscription/ONE-SHOT-PROMPT.md`](./claude-code-subscription/ONE-SHOT-PROMPT.md)
- [`cursor-agent-subscription/ONE-SHOT-PROMPT.md`](./cursor-agent-subscription/ONE-SHOT-PROMPT.md)
- [`muse-personal-subscription/ONE-SHOT-PROMPT.md`](./muse-personal-subscription/ONE-SHOT-PROMPT.md)

Each prompt bakes in every Windows 11 lesson learned:
- UTF-8 stdin JSON envelope (`[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)`)
- Temp UTF-8 no-BOM MCP configuration files with sentinel replacement (`__BUZZ_MCP_CONFIG__` / `__BUZZ_PLUGIN_DIR__`)
- Short temp wrapper keys to avoid Windows PowerShell 5.1's `MAX_PATH` (260-char) limit
- Stripping `ANTHROPIC_API_KEY` and `CURSOR_API_KEY` from child processes
- Completion-gated Buzz MCP send tracking so rejected tool calls still deliver a fallback text reply
- Pre-approval of Buzz MCP tools only (`--allowedTools mcp__buzz` for Claude; `Mcp(plugin-buzz-*-buzz:*)` workspace rule for Cursor)
- Session IDs saved per conversation, where a failed save never turns a delivered answer into an error
- Automated hostile-prompt injection and >100 KB prompt verification gates

## Repository Structure

```text
buzz-subscription-harnesses/
├── README.md
├── DECISIONS.md
├── LICENSE
├── .gitignore
├── assets/
│   ├── overview.svg
│   └── active-harnesses.png
├── docs/
│   └── ASK-REGS-SOR-USE-CASE.md
├── claude-code-subscription/
│   ├── manifest.json
│   ├── plugin.js
│   ├── verify.mjs
│   ├── verify-large-prompt.mjs
│   ├── README.md
│   └── ONE-SHOT-PROMPT.md
├── cursor-agent-subscription/
    ├── manifest.json
    ├── plugin.js
    ├── verify.mjs
    ├── verify-large-prompt.mjs
    ├── README.md
    └── ONE-SHOT-PROMPT.md
└── muse-personal-subscription/
    ├── manifest.json
    ├── plugin.js
    ├── setup-windows.ps1
    ├── windows-auth-export.py
    ├── verify.mjs
    ├── verify-large-prompt.mjs
    ├── README.md
    └── ONE-SHOT-PROMPT.md
```

## Risk Note

Claude and Cursor drive official signed-in CLIs without reading stored tokens. Muse is an exception: its unofficial bridge requires an explicit browser-cookie export owned by `muse-cli` and depends on an internal, unversioned Muse gateway. Each provider's terms govern use, and automated use may risk your account. Use at your own discretion.

## License

MIT — see [`LICENSE`](./LICENSE).
