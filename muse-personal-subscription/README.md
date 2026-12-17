# Muse Personal Agent (Unofficial) — Buzz Plugin for Windows 11

This folder registers a personal [Muse](https://muse.ai/) account as a Buzz Agent Builder harness through the independent, MIT-licensed [`muse-cli`](https://github.com/nikships/muse-cli) project.

> **Important:** This is an unofficial community integration. Meta's Muse Windows app does not expose a documented general-purpose agent CLI or public personal-agent API. `muse-cli` uses Muse's internal, unversioned gateway, which can change without notice. This repository is not affiliated with or endorsed by Meta.

## What it does

- creates one persistent Muse side chat per Buzz thread or channel;
- preserves multi-turn context through that side chat;
- accepts configurable 30–600 second reply waits and agent instructions;
- launches a fixed PowerShell process with prompts delivered as UTF-8 JSON over stdin;
- keeps Muse authentication in `muse-cli`'s user-profile cookie file rather than in Buzz;
- exposes a Settings-card connection test without displaying cookie values.

## Current limitations

- Muse cannot call Buzz MCP tools through this bridge.
- Buzz attachments and Muse-generated files are not bridged.
- Stopping a Buzz turn kills the local CLI process, but a request already accepted by Muse may continue remotely.
- The installed Muse Windows app login is separate and cannot be reused by this plugin.
- Muse's internal gateway and `muse-cli` can change independently of this repository.

## Prerequisites

- Windows 11 and the [Buzz desktop app](https://github.com/block/buzz-app)
- an active Muse account/subscription
- [uv](https://docs.astral.sh/uv/getting-started/installation/)
- Node.js/npm (for the Chrome cookie-export helper and verification scripts)
- Google Chrome, or Firefox for `muse-cli`'s direct Firefox export route

## Fast Windows setup

From this folder, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1
```

The script:

1. installs `muse-cli` with `uv` and `agent-browser` with npm;
2. opens `muse.ai` and Chrome's remote-debugging approval page;
3. pauses for you to sign in and explicitly type `EXPORT` before any cookie copy;
4. delegates the export to `muse-cli` through a narrow Windows compatibility wrapper;
5. runs `muse-cli status` to verify the account connection.

The helper exists because `muse-cli 0.3.34` invokes the npm `agent-browser` shim by a bare name that Windows Python does not resolve to `agent-browser.cmd`. `windows-auth-export.py` resolves only that executable and otherwise delegates the export unchanged to `muse-cli`. Re-run without reinstalling dependencies using:

```powershell
.\setup-windows.ps1 -SkipInstall
```

### Firefox alternative

Sign in at `https://muse.ai/` in Firefox, leave Firefox open, then run:

```powershell
uv tool install muse-cli
muse-cli auth export --browser firefox
muse-cli status
```

Authentication cookies are stored by `muse-cli` at `~/.config/muse-cli/cookies.txt`. Never commit, upload, or paste that file. Review `muse-cli` and Muse's current terms before exporting a session.

## Install in Buzz

1. Open **Settings > Plugins > Manage plugins**.
2. Select **Add**.
3. Under **Add from folder**, select **Browse**.
4. Choose this `muse-personal-subscription` folder.
5. Review the declared fixed PowerShell process and select **Install plugin**.
6. Open **Settings > Muse Personal Agent (Unofficial)** and run **Test Muse connection**.
7. Open **Agents**, create an agent, and select **Muse Personal Agent (Unofficial)**.
8. Save it and mention the new agent in a Buzz thread.

Use **Browse**, not drag-and-drop, so Buzz retains a reloadable source-folder path.

## Local verification

```powershell
node --check plugin.js
node verify.mjs
node verify-large-prompt.mjs
[void][scriptblock]::Create((Get-Content .\setup-windows.ps1 -Raw))
```

The synthetic launcher test verifies manifest parsing, diagnostics, side-chat creation, and a >100 KB hostile Unicode prompt without truncation or PowerShell evaluation. It does not contact Muse. A successful `muse-cli status`, Settings-card test, and live Buzz mention are separate acceptance gates.

## Live acceptance checklist

1. **Connection:** `muse-cli status` and **Test Muse connection** succeed.
2. **Exact reply:** request a unique exact string and confirm one response.
3. **Continuity:** provide a nonce, then request it in a second turn in the same Buzz thread.
4. **Isolation:** start another Buzz thread and confirm it receives a different Muse side chat.
5. **Cancel:** stop a safe long-running request and confirm Buzz ends the local process without a late duplicate reply.
6. **Limitations:** confirm the agent does not claim it can call Buzz tools or process attachments.

## Troubleshooting

- **`muse-cli` not found (`BUZZ_MUSE_CLI_NOT_FOUND`):** Run `uv tool install muse-cli` (or `.\setup-windows.ps1`) and confirm `%APPDATA%\uv\tools\muse-cli\Scripts\python.exe` exists.
- **Chrome remote debugging denied or timed out (port `9222`):** Open `chrome://inspect/#remote-debugging` in the opened Chrome window, turn on **Allow remote debugging for this browser instance**, click **Allow** when Chrome prompts, and re-run `.\setup-windows.ps1 -SkipInstall`.
- **Signed out or expired cookies (`~/.config/muse-cli/cookies.txt`):** The native Muse Windows desktop login cannot be reused directly; re-authenticate in Chrome/Firefox and re-run cookie export.
- **Agent asks for Buzz tools or file attachments:** Expected — the bridge sets `tools: false` and supports text turns only.

## Security design

- prompts are UTF-8 JSON data on stdin and are never interpolated into PowerShell;
- temporary payload/helper files are deleted in a `finally` block;
- the plugin never reads, prints, or returns cookie values;
- no credentials, authorization headers, or browser profile data belong in this repository;
- first plugin installation and browser-cookie export remain explicit owner approval steps.

## Build/install with another Buzz agent

See [`ONE-SHOT-PROMPT.md`](./ONE-SHOT-PROMPT.md).

## Verified development state

- Muse Windows package observed during development: `Facebook.Muse 6.31.0.0`
- `muse-cli` live-tested during development: `0.3.34`
- live exact-reply and structured-task tests succeeded on the development machine

Those observations do not guarantee future compatibility with Muse's internal gateway.
