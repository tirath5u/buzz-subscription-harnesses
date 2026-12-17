export const inject = ["react", "agents", "host", "settingsCards"];

export function apply(ctx) {
  const React = ctx.react;
  const h = React.createElement;
  const { agents, host } = ctx;
  const TYPE_ID = "muse-personal-subscription";
  const DEFAULT_CONFIG = {
    scope: "thread",
    waitSeconds: 180,
    instructions: "",
  };
  const activeProcesses = new Set();

  ctx.effect(() => () => {
    for (const process of activeProcesses) void process.kill();
    activeProcesses.clear();
  });

  function normalized(value) {
    const raw = value && typeof value === "object" ? value : {};
    const wait = Number(raw.waitSeconds);
    return {
      scope: raw.scope === "channel" ? "channel" : "thread",
      waitSeconds: Number.isFinite(wait) ? Math.max(30, Math.min(600, Math.round(wait))) : DEFAULT_CONFIG.waitSeconds,
      instructions: typeof raw.instructions === "string" ? raw.instructions : "",
    };
  }

  async function captureProcess(id, input, options = {}) {
    if (!host.spawn) throw new Error("Process launching is unavailable. Use the Buzz desktop app.");
    let stdout = "";
    let stderr = "";
    const process = await host.spawn(id, {
      onStdout(data) { stdout += data; options.onStdout?.(data); },
      onStderr(data) { stderr += data; options.onStderr?.(data); },
    });
    activeProcesses.add(process);
    options.onProcess?.(process);
    await process.end(JSON.stringify(input));
    const code = await process.exited.finally(() => activeProcesses.delete(process));
    return { code, stdout, stderr };
  }

  function lastJson(text) {
    const raw = String(text ?? "").trim();
    if (!raw) return undefined;
    try { return JSON.parse(raw); } catch { /* fall through for mixed log output */ }
    const lines = raw.split(/\r?\n/).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      try { return JSON.parse(lines[i]); } catch { /* keep looking */ }
    }
    return undefined;
  }

  async function diagnose(checkAccount = false) {
    try {
      const result = await captureProcess("muse", { command: checkAccount ? "status" : "diagnose" });
      const parsed = lastJson(result.stdout) ?? {};
      return {
        found: parsed.found === true || (checkAccount && result.code === 0 && Boolean(parsed.vm_id)),
        authenticated: checkAccount && result.code === 0 && Boolean(parsed.vm_id),
        python: typeof parsed.python === "string" ? parsed.python : "",
        version: typeof parsed.version === "string" ? parsed.version : "",
        error: result.code === 0 ? "" : (result.stderr || parsed.error || `exit ${result.code}`).trim(),
      };
    } catch (error) {
      return { found: false, authenticated: false, python: "", version: "", error: String(error) };
    }
  }

  async function runAccountTest() {
    const diagnostic = await diagnose(false);
    if (!diagnostic.found) {
      return { ok: false, text: "The unofficial `muse-cli` package was not found. Install it explicitly with `uv tool install muse-cli`, then complete its browser-cookie login flow." };
    }
    const account = await diagnose(true);
    if (!account.authenticated) {
      return { ok: false, text: `muse-cli is installed but could not access a Muse account. ${account.error || "Run `muse-cli auth export` after signing in at muse.ai in a supported browser."}` };
    }
    return { ok: true, text: `Connected through muse-cli${diagnostic.version ? ` ${diagnostic.version}` : ""}. The returned Muse VM/account status was readable.` };
  }

  function Fields({ config, onChange, disabled = false }) {
    const value = normalized(config);
    const field = (label, control, hint) => h("label", { style: { display: "grid", gap: "var(--space-1)" } },
      h("span", null, label), control, hint ? h("small", null, hint) : null);
    return h("div", { style: { display: "grid", gap: "var(--space-3)" } },
      field("Conversation scope", h("select", {
        value: value.scope, disabled,
        onChange: (event) => onChange({ ...value, scope: event.target.value }),
      },
      h("option", { value: "thread" }, "One Muse side chat per Buzz thread"),
      h("option", { value: "channel" }, "One Muse side chat per Buzz channel"))),
      field("Reply wait (seconds)", h("input", {
        type: "number", min: 30, max: 600, step: 30, value: value.waitSeconds, disabled,
        onChange: (event) => onChange({ ...value, waitSeconds: Number(event.target.value) }),
      }), "Muse may continue working remotely after this local wait ends."),
      field("Agent instructions", h("textarea", {
        value: value.instructions, disabled, rows: 7,
        placeholder: "Describe this agent’s role and preferred working style.",
        onChange: (event) => onChange({ ...value, instructions: event.target.value }),
      }))
    );
  }

  function TestPanel() {
    const [status, setStatus] = React.useState({ running: false, text: "" });
    const test = async () => {
      setStatus({ running: true, text: "Checking muse-cli and account access…" });
      const result = await runAccountTest();
      setStatus({ running: false, text: result.text, ok: result.ok });
    };
    return h("div", { className: "ui-card", style: { padding: "var(--space-panel-inset)", display: "grid", gap: "var(--space-2)" } },
      h("h3", null, "Muse connection test"),
      h("p", null, "This runs the third-party muse-cli status command. It does not display or return cookie values to Buzz."),
      h("button", { type: "button", disabled: status.running, onClick: test }, status.running ? "Testing…" : "Test Muse connection"),
      status.text ? h("p", { role: "status" }, status.text) : null
    );
  }

  function RiskNotice() {
    return h("div", { className: "ui-card", style: { padding: "var(--space-panel-inset)", display: "grid", gap: "var(--space-2)" } },
      h("h3", null, "Important: unofficial bridge"),
      h("p", null, "Meta’s Muse desktop app does not expose a documented CLI or public personal-agent API. This plugin depends on the independent MIT-licensed muse-cli project, which uses Muse’s internal, unversioned gateway protocol."),
      h("p", null, "The native Muse app login is not reused. muse-cli has its own explicit browser-cookie export step and stores those cookies in your user profile. Review that project and Muse’s terms before connecting it."),
      h("p", null, "Muse cannot call Buzz MCP tools through this bridge. Buzz sends the conversation prompt to Muse and posts Muse’s returned text as the agent reply; file attachments and native Buzz tool activity are not bridged."));
  }

  function CreateConfiguration({ config, onChange, disabled, harnessControl, onReadyChange }) {
    React.useEffect(() => { onReadyChange?.(true); }, [onReadyChange]);
    return h("div", { style: { display: "grid", gap: "var(--space-3)" } }, harnessControl, h(RiskNotice), h(Fields, { config, onChange, disabled }));
  }

  function SettingsTab({ agent, save, settingsContent }) {
    const [draft, setDraft] = React.useState(() => normalized(agent.config));
    const [saving, setSaving] = React.useState(false);
    const [message, setMessage] = React.useState("");
    React.useEffect(() => setDraft(normalized(agent.config)), [agent.config]);
    const submit = async () => {
      setSaving(true); setMessage("");
      try { await save(draft); setMessage("Saved."); }
      catch (error) { setMessage(String(error)); }
      finally { setSaving(false); }
    };
    return h("section", { style: { display: "grid", gap: "var(--space-4)", padding: "var(--space-panel-inset)" } },
      settingsContent, h(RiskNotice), h(Fields, { config: draft, onChange: setDraft, disabled: saving }),
      h("div", null, h("button", { type: "button", disabled: saving, onClick: submit }, saving ? "Saving…" : "Save settings")),
      message ? h("p", { role: "status" }, message) : null, h(TestPanel));
  }

  function GlobalSettings() {
    const [diagnostic, setDiagnostic] = React.useState(null);
    React.useEffect(() => { let live = true; void diagnose(false).then((value) => live && setDiagnostic(value)); return () => { live = false; }; }, []);
    return h("section", { style: { display: "grid", gap: "var(--space-4)" } },
      h("h2", null, "Muse Personal Agent (Unofficial)"), h(RiskNotice),
      diagnostic === null ? h("p", null, "Checking muse-cli…")
        : !diagnostic.found ? h("p", { role: "alert" }, "muse-cli was not found. This plugin deliberately does not install or extract credentials for you.")
        : h("p", null, `Found muse-cli${diagnostic.version ? ` ${diagnostic.version}` : ""}${diagnostic.python ? ` via ${diagnostic.python}` : ""}.`),
      h(TestPanel));
  }

  ctx.settingsCards.register({ id: "muse-personal", title: "Muse Personal Agent (Unofficial)", group: "Plugins", component: GlobalSettings });

  agents.register({
    id: TYPE_ID,
    title: "Muse Personal Agent (Unofficial)",
    description: "Use a muse.ai personal agent through the independent muse-cli bridge.",
    defaults: () => ({ config: DEFAULT_CONFIG }),
    carry: (saved) => {
      const value = normalized(saved);
      return value.instructions.trim() ? { instructions: value.instructions } : {};
    },
    adopt: (carry, saved) => ({ ...normalized(saved), instructions: carry.instructions ?? normalized(saved).instructions }),
    summary: () => "Muse personal agent",
    CreateConfiguration,
    createModelReportsReadiness: true,
    syncedSettings: {
      schema: { scope: ["thread", "channel"] },
      withSynced(saved, settings) { return normalized({ ...saved, scope: settings.scope ?? DEFAULT_CONFIG.scope }); },
    },
    tabs: [{ id: "settings", title: "Settings", role: "settings", component: SettingsTab }],
    timeoutMs: 12 * 60 * 1000,
    resumes: true,
    async run(delivery) {
      const config = normalized(delivery.config);
      const conversation = await agents.harness.conversation(delivery, config.scope);
      if (!conversation) { delivery.ignored?.(); return; }

      const diagnostic = await diagnose(false);
      if (!diagnostic.found) {
        await agents.harness.reply(delivery.agent, conversation,
          "The unofficial `muse-cli` bridge is not installed. Review it at https://github.com/nikships/muse-cli, then install it explicitly with `uv tool install muse-cli` if you accept its internal-API and cookie-storage model.",
          { notifyOwner: true });
        throw new Error("muse-cli not found");
      }
      const account = await diagnose(true);
      if (!account.authenticated) {
        await agents.harness.reply(delivery.agent, conversation,
          "muse-cli is installed but not authenticated. The native Muse desktop login is separate. Sign in at https://muse.ai/ in a supported browser and run `muse-cli auth export`, then test the connection in Buzz Settings.",
          { notifyOwner: true });
        throw new Error(account.error || "muse-cli is not authenticated");
      }

      const storageKey = `community.muse-personal-subscription/session/${delivery.agent.key}/${encodeURIComponent(conversation.key)}`;
      let saved = {};
      try { saved = JSON.parse((await agents.storage.read(storageKey)) ?? "{}"); } catch { /* start a new side chat */ }

      const system = await agents.harness.systemPrompt(delivery, {
        scope: config.scope,
        instructions: [
          config.instructions.trim(),
          "You are responding as an agent inside Buzz. Return only the answer to the current request. You cannot call Buzz tools through this bridge, so do not claim that you posted messages, changed Buzz settings, or attached files unless the prompt itself proves it.",
        ].filter(Boolean).join("\n\n"),
        tools: false,
      });
      const turn = await agents.harness.turnPrompt(delivery, conversation, { cursor: saved.cursor });
      const prompt = saved.sessionId ? turn.text : `${system}\n\n${turn.text}`;

      let sessionId = typeof saved.sessionId === "string" ? saved.sessionId : "";
      if (!sessionId) {
        const started = await captureProcess("muse", { command: "session-start", title: "Buzz agent conversation" });
        const startData = lastJson(started.stdout) ?? {};
        sessionId = String(startData.session_id ?? startData.id ?? "");
        if (started.code !== 0 || !sessionId) {
          turn.restore();
          throw new Error((started.stderr || startData.error || "Muse could not create a side chat").trim());
        }
        try { await agents.storage.set(storageKey, JSON.stringify({ sessionId, cursor: saved.cursor })); } catch { /* continue; a later turn may create another side chat */ }
      }

      let process;
      let accepted = false;
      const stop = async () => { if (process) await process.kill(); };
      try {
        const resultPromise = captureProcess("muse", {
          command: "send", text: prompt, thread: sessionId, wait: config.waitSeconds,
        }, { onProcess(value) { process = value; } });
        delivery.acknowledged?.();
        accepted = true;
        delivery.interruptible?.(stop);
        const abort = () => void stop();
        delivery.signal.addEventListener("abort", abort, { once: true });
        const result = await resultPromise;
        delivery.signal.removeEventListener("abort", abort);
        if (delivery.signal.aborted) return;
        const data = lastJson(result.stdout) ?? {};
        if (result.code !== 0) throw new Error((result.stderr || data.error || `muse-cli exited with code ${result.code}`).trim());
        const text = typeof data.reply?.text === "string" ? data.reply.text.trim() : "";
        if (text) {
          await agents.harness.reply(delivery.agent, conversation, text);
        } else if (data.sent === true) {
          await agents.harness.reply(delivery.agent, conversation,
            `Muse accepted the request but did not return a reply within ${config.waitSeconds} seconds. It may still be working in the Muse side chat.`);
        } else {
          throw new Error("muse-cli returned no usable reply");
        }
        try { await agents.storage.set(storageKey, JSON.stringify({ sessionId, cursor: turn.cursor })); } catch { /* a successful reply must not become a false failure */ }
      } catch (error) {
        if (!accepted) turn.restore();
        throw error;
      } finally {
        if (process) activeProcesses.delete(process);
      }
    },
  });
}
