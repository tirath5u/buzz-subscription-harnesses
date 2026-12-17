# One-Shot Prompt: Install and Verify Muse Personal Agent for Buzz on Windows 11

> This integration is unofficial. It uses the independent MIT-licensed `muse-cli`, which talks to Muse's internal, unversioned gateway. It is not affiliated with or endorsed by Meta. Review the repository and Muse's current terms before continuing.

Copy the prompt below into a capable Buzz coding agent. It preserves the required human approval gates for plugin installation and browser-session export.

```markdown
Install and verify the repository's **Muse Personal Agent (Unofficial)** plugin on this Windows 11 computer.

1. Read `muse-personal-subscription/README.md`, `manifest.json`, `plugin.js`, `setup-windows.ps1`, and `windows-auth-export.py` before running anything.
2. Explain that this is an unofficial bridge using Muse's internal, unversioned protocol and that browser cookies will be stored under the current Windows profile. Do not claim Meta endorsement.
3. Run the local checks from `muse-personal-subscription`:
   - `node --check plugin.js`
   - `node verify.mjs`
   - `node verify-large-prompt.mjs`
   - parse `setup-windows.ps1` without executing it to confirm PowerShell syntax.
4. Ask for approval before installing software or exporting browser cookies. After approval, run `powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1` and let the owner complete Chrome sign-in, remote-debugging approval, and the explicit `EXPORT` confirmation.
5. Confirm `muse-cli status` succeeds without displaying cookie values or other credentials.
6. Ask the owner to install the folder through **Buzz Settings > Plugins > Manage plugins > Add > Browse**, reviewing the declared local PowerShell process.
7. Run **Test Muse connection** in the plugin card.
8. Create a Muse agent, mention it in a fresh Buzz thread, and verify:
   - exact single reply;
   - a second-turn continuity test;
   - Stop/cancel behavior;
   - a clear limitation notice: Muse cannot call Buzz MCP tools or receive Buzz attachments through this bridge.
9. Report exact commands/tests run and any unverified behavior. Never commit or print `~/.config/muse-cli/cookies.txt`.
```
