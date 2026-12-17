export const inject = ["react", "agents", "host", "settingsCards"];

export function apply(ctx) {
  const React = ctx.react;
  const h = React.createElement;
  const { agents, host } = ctx;
  const TYPE_ID = "perplexity-computer-subscription";
  const MODES = ["light", "standard", "high", "ultra"];
  const EFFORTS = ["", "none", "minimal", "low", "medium", "high", "xhigh", "max"];
  const DEFAULT_CONFIG = {
    scope: "thread",
    selection: "",
    effort: "",
    waitSeconds: 600,
    incognito: false,
    instructions: "",
  };
  const activeProcesses = new Set();
  let discovered = { models: [], modes: [], defaultModel: "", defaultMode: "" };
  let refreshPromise;

  ctx.effect(() => () => {
    for (const process of activeProcesses) void process.kill();
    activeProcesses.clear();
  });

  function normalized(value) {
    const raw = value && typeof value === "object" ? value : {};
    const wait = Number(raw.waitSeconds);
    const selection = typeof raw.selection === "string" ? raw.selection.trim() : "";
    return {
      scope: raw.scope === "channel" ? "channel" : "thread",
      selection: /^(mode:(light|standard|high|ultra)|model:[A-Za-z0-9][A-Za-z0-9._\-/]{0,119})$/.test(selection)
        ? selection
        : "",
      effort: EFFORTS.includes(raw.effort) ? raw.effort : "",
      waitSeconds: Number.isFinite(wait) ? Math.max(60, Math.min(900, Math.round(wait))) : DEFAULT_CONFIG.waitSeconds,
      incognito: raw.incognito === true,
      instructions: typeof raw.instructions === "string" ? raw.instructions : "",
    };
  }

  function selectionParts(config) {
    if (config.selection.startsWith("model:")) {
      return { model: config.selection.slice("model:".length), effort: config.effort, mode: "" };
    }
    if (config.selection.startsWith("mode:")) {
      return { model: "", effort: "", mode: config.selection.slice("mode:".length) };
    }
    return { model: "", effort: "", mode: "" };
  }

  async function captureProcess(input, options = {}) {
    if (!host.spawn) throw new Error("Process launching is unavailable. Use the Buzz desktop app.");
    let stdout = "";
    let stderr = "";
    const process = await host.spawn("perplexity", {
      onStdout(data) { stdout += data; },
      onStderr(data) { stderr += data; },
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
    try { return JSON.parse(raw); } catch { /* mixed log output */ }
    const lines = raw.split(/\r?\n/).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      try { return JSON.parse(lines[i]); } catch { /* keep looking */ }
    }
    return undefined;
  }

  async function runCommand(input) {
    const result = await captureProcess(input);
    const data = lastJson(result.stdout) ?? {};
    if (result.code !== 0 || data.ok === false) {
      throw new Error(String([data.error, data.stderr, result.stderr].filter(Boolean).join("\n") || `Perplexity bridge exited with code ${result.code}`).trim());
    }
    return data;
  }

  function parseModels(data) {
    const root = data?.structured && typeof data.structured === "object" ? data.structured : {};
    const models = (Array.isArray(root.models) ? root.models : [])
      .filter((m) => m && typeof m.id === "string")
      .map((m) => ({
        id: m.id,
        label: String(m.label || m.name || m.display_name || m.id),
        efforts: Array.isArray(m.efforts) ? m.efforts.filter((e) => EFFORTS.includes(e)) : [],
        defaultEffort: typeof m.default_effort === "string" ? m.default_effort : "",
        fast: m.fast === true,
      }));
    const modes = (Array.isArray(root.modes) ? root.modes : [])
      .filter((m) => m && MODES.includes(m.id || m.mode || m.name))
      .map((m) => ({
        id: m.id || m.mode || m.name,
        model: typeof m.model === "string" ? m.model : "",
        effort: typeof m.effort === "string" ? m.effort : "",
      }));
    return {
      models,
      modes: modes.length ? modes : MODES.map((id) => ({ id, model: "", effort: "" })),
      defaultModel: typeof root.default_model === "string" ? root.default_model : "",
      defaultMode: typeof root.default_mode === "string" ? root.default_mode : "",
    };
  }

  function refreshModels() {
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      try {
        const data = await runCommand({ command: "models", waitSeconds: 300 });
        const parsed = parseModels(data);
        if (parsed.models.length || parsed.modes.length) discovered = parsed;
      } catch { /* picker falls back to modes and the account default */ }
      return discovered;
    })().finally(() => { refreshPromise = undefined; });
    return refreshPromise;
  }

  function pickerOptions(current) {
    const options = [{
      value: "",
      label: discovered.defaultModel
        ? `Account default (${discovered.defaultModel})`
        : "Account default model",
    }];
    for (const mode of discovered.modes.length ? discovered.modes : MODES.map((id) => ({ id }))) {
      options.push({
        value: `mode:${mode.id}`,
        label: `Mode: ${mode.id}${mode.model ? ` (${mode.model}${mode.effort ? `, ${mode.effort}` : ""})` : ""}`,
      });
    }
    for (const model of discovered.models) {
      options.push({
        value: `model:${model.id}`,
        label: `${model.label}${model.fast ? " (fast)" : ""}`,
      });
    }
    if (current && !options.some((option) => option.value === current)) {
      options.push({ value: current, label: `${current.replace(/^(model|mode):/, "")} (configured)` });
    }
    return options;
  }

  function Fields({ config, onChange, disabled = false }) {
    const value = normalized(config);
    const [options, setOptions] = React.useState(() => pickerOptions(value.selection));
    const [refreshing, setRefreshing] = React.useState(false);
    const [refreshNote, setRefreshNote] = React.useState("");
    const refresh = async () => {
      setRefreshing(true);
      await refreshModels();
      setOptions(pickerOptions(value.selection));
      setRefreshing(false);
      setRefreshNote(discovered.models.length
        ? `${discovered.models.length} model(s) loaded from your account.`
        : "No models loaded yet. Run the connection test below and sign in first.");
    };
    React.useEffect(() => { void refresh(); }, [value.selection]);
    const field = (label, control, hint) => h("label", { style: { display: "grid", gap: "var(--space-1)" } },
      h("span", null, label), control, hint ? h("small", null, hint) : null);
    return h("div", { style: { display: "grid", gap: "var(--space-3)" } },
      field("Model or mode", h("select", {
        value: value.selection, disabled,
        onChange: (event) => onChange({ ...value, selection: event.target.value }),
      }, ...options.map((option) => h("option", { key: option.value || "default", value: option.value }, option.label))),
      "The list comes from Perplexity's models_list for your signed-in account, so it shows only models your plan allows. Create one Buzz agent per model to compare them side by side."),
      h("div", null,
        h("button", { type: "button", disabled: disabled || refreshing, onClick: refresh },
          refreshing ? "Loading models..." : "Refresh model list"),
        refreshNote ? h("small", null, ` ${refreshNote}`) : null),
      field("Effort (model selections only)", h("select", {
        value: value.effort, disabled: disabled || !value.selection.startsWith("model:"),
        onChange: (event) => onChange({ ...value, effort: event.target.value }),
      }, ...EFFORTS.map((effort) => h("option", { key: effort || "default", value: effort },
        effort || "Model default")))),
      field("Conversation scope", h("select", {
        value: value.scope, disabled,
        onChange: (event) => onChange({ ...value, scope: event.target.value }),
      },
      h("option", { value: "thread" }, "One Perplexity thread per Buzz thread"),
      h("option", { value: "channel" }, "One Perplexity thread per Buzz channel"))),
      field("Reply wait (seconds)", h("input", {
        type: "number", min: 60, max: 900, step: 60, value: value.waitSeconds, disabled,
        onChange: (event) => onChange({ ...value, waitSeconds: Number(event.target.value) }),
      }), "Computer tasks can take minutes. If the wait ends first, the task keeps running in Perplexity."),
      field("Incognito", h("input", {
        type: "checkbox", checked: value.incognito, disabled,
        onChange: (event) => onChange({ ...value, incognito: event.target.checked }),
      }), "New threads are not saved to Perplexity history or memory and expire after 24 hours."),
      field("Agent instructions", h("textarea", {
        value: value.instructions, disabled, rows: 7,
        placeholder: "Describe this agent's role and preferred working style.",
        onChange: (event) => onChange({ ...value, instructions: event.target.value }),
      }))
    );
  }

  function Notice() {
    return h("div", { className: "ui-card", style: { padding: "var(--space-panel-inset)", display: "grid", gap: "var(--space-2)" } },
      h("h3", null, "Perplexity Computer, signed in with your account"),
      h("p", null, "This uses Perplexity's official Computer MCP server. The first connection opens your browser to sign in to Perplexity and approve access (OAuth). No API key is used and no browser cookies are read."),
      h("p", null, "Usage is billed against your Perplexity account's Computer credits, not an API balance. A Pro plan's included usage applies first; heavy use can spend credits."),
      h("p", null, "This is Perplexity Computer, not the Search model picker: the models offered are the ones models_list returns for your account, which can differ from Search. Computer cannot call Buzz tools through this bridge; Buzz sends the prompt and posts the returned text."));
  }

  function TestPanel() {
    const [status, setStatus] = React.useState({ running: false, text: "" });
    const test = async () => {
      setStatus({ running: true, text: "Connecting to Perplexity. If a browser window opens, sign in and approve access." });
      try {
        const data = await runCommand({ command: "models", waitSeconds: 300 });
        discovered = parseModels(data);
        const usage = await runCommand({ command: "usage", waitSeconds: 300 }).catch(() => null);
        const names = discovered.models.map((m) => m.label).join(", ");
        setStatus({
          running: false,
          ok: true,
          text: `Connected. ${discovered.models.length} model(s) available to your account${names ? `: ${names}` : ""}.`
            + (usage?.text ? ` Usage: ${usage.text}` : ""),
        });
      } catch (error) {
        setStatus({ running: false, ok: false, text: String(error?.message || error) });
      }
    };
    return h("div", { className: "ui-card", style: { padding: "var(--space-panel-inset)", display: "grid", gap: "var(--space-2)" } },
      h("h3", null, "Perplexity connection test"),
      h("p", null, "Lists the models your account can use and checks remaining Computer usage. This spends no credits."),
      h("button", { type: "button", disabled: status.running, onClick: test },
        status.running ? "Connecting..." : "Test Perplexity connection"),
      status.text ? h("p", { role: "status" }, status.text) : null);
  }

  function CreateConfiguration({ config, onChange, disabled, harnessControl, onReadyChange }) {
    React.useEffect(() => { onReadyChange?.(true); }, [onReadyChange]);
    return h("div", { style: { display: "grid", gap: "var(--space-3)" } },
      harnessControl, h(Notice), h(Fields, { config, onChange, disabled }), h(TestPanel));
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
      settingsContent, h(Notice), h(Fields, { config: draft, onChange: setDraft, disabled: saving }),
      h("div", null, h("button", { type: "button", disabled: saving, onClick: submit },
        saving ? "Saving..." : "Save settings")),
      message ? h("p", { role: "status" }, message) : null, h(TestPanel));
  }

  function GlobalSettings() {
    return h("section", { style: { display: "grid", gap: "var(--space-4)" } },
      h("h2", null, "Perplexity Computer (Subscription)"), h(Notice), h(TestPanel));
  }

  ctx.settingsCards.register({
    id: "perplexity-computer",
    title: "Perplexity Computer (Subscription)",
    group: "Plugins",
    component: GlobalSettings,
  });

  agents.register({
    id: TYPE_ID,
    title: "Perplexity Computer (Subscription)",
    description: "Use Perplexity Computer in Buzz through its official MCP server, signed in with your Perplexity account. Pick a model per agent.",
    defaults: () => ({ config: DEFAULT_CONFIG }),
    carry: (saved) => {
      const value = normalized(saved);
      return value.instructions.trim() ? { instructions: value.instructions } : {};
    },
    adopt: (carry, saved) => ({ ...normalized(saved), instructions: carry.instructions ?? normalized(saved).instructions }),
    summary: (agent) => {
      const value = normalized(agent.config);
      return value.selection ? `Perplexity ${value.selection.replace(/^(model|mode):/, "")}` : "Perplexity Computer";
    },
    CreateConfiguration,
    createModelReportsReadiness: true,
    models: (agent) => ({
      current: normalized(agent.config).selection,
      models: pickerOptions(normalized(agent.config).selection)
        .map((option) => ({ id: option.value, label: option.label, efforts: [] })),
    }),
    syncedSettings: {
      schema: { scope: ["thread", "channel"], selection: "string", effort: "string" },
      withSynced(saved, settings) {
        return normalized({
          ...saved,
          scope: settings.scope ?? DEFAULT_CONFIG.scope,
          selection: settings.selection ?? DEFAULT_CONFIG.selection,
          effort: settings.effort ?? DEFAULT_CONFIG.effort,
        });
      },
    },
    tabs: [{ id: "settings", title: "Settings", role: "settings", component: SettingsTab }],
    timeoutMs: 16 * 60 * 1000,
    resumes: true,
    async run(delivery) {
      const config = normalized(delivery.config);
      if (delivery.model && typeof delivery.model === "string") {
        const candidate = delivery.model.startsWith("mode:") || delivery.model.startsWith("model:")
          ? delivery.model
          : `model:${delivery.model}`;
        if (normalized({ ...config, selection: candidate }).selection) config.selection = candidate;
      }
      const conversation = await agents.harness.conversation(delivery, config.scope);
      if (!conversation) { delivery.ignored?.(); return; }

      const storageKey = `community.perplexity-computer-subscription/thread/${delivery.agent.key}/${encodeURIComponent(conversation.key)}`;
      let saved = {};
      try { saved = JSON.parse((await agents.storage.read(storageKey)) ?? "{}"); } catch { /* new thread */ }

      const system = await agents.harness.systemPrompt(delivery, {
        scope: config.scope,
        instructions: [
          config.instructions.trim(),
          "You are responding as an agent inside Buzz. Return only the answer to the current request. You cannot call Buzz tools through this bridge, so do not claim that you posted messages, changed Buzz settings, or attached files unless the prompt itself proves it.",
        ].filter(Boolean).join("\n\n"),
        tools: false,
      });
      const turn = await agents.harness.turnPrompt(delivery, conversation, { cursor: saved.cursor });
      const threadId = typeof saved.threadId === "string" ? saved.threadId : "";
      const message = threadId ? turn.text : `${system}\n\n${turn.text}`;
      const parts = selectionParts(config);

      let process;
      let accepted = false;
      const stop = async () => { if (process) await process.kill(); };
      try {
        const resultPromise = (async () => {
          const result = await captureProcess({
            command: "send",
            message,
            threadId,
            model: parts.model,
            effort: parts.effort,
            mode: parts.mode,
            incognito: config.incognito,
            waitSeconds: config.waitSeconds,
          }, { onProcess(value) { process = value; } });
          const data = lastJson(result.stdout) ?? {};
          if (result.code !== 0 || data.ok === false) {
            throw new Error(String([data.error, data.stderr, result.stderr].filter(Boolean).join("\n") || `Perplexity bridge exited with code ${result.code}`).trim());
          }
          return data;
        })();
        delivery.acknowledged?.();
        accepted = true;
        delivery.interruptible?.(stop);
        const abort = () => void stop();
        delivery.signal.addEventListener("abort", abort, { once: true });
        const data = await resultPromise;
        delivery.signal.removeEventListener("abort", abort);
        if (delivery.signal.aborted) return;

        const text = typeof data.text === "string" ? data.text.trim() : "";
        if (text) {
          await agents.harness.reply(delivery.agent, conversation, text);
        } else if (data.event === "timeout" || data.taskStatus === "working") {
          await agents.harness.reply(delivery.agent, conversation,
            `Perplexity Computer is still working after ${config.waitSeconds} seconds. The task continues in Perplexity; send a follow-up here and I will pick up the same thread.`);
        } else if (data.event) {
          await agents.harness.reply(delivery.agent, conversation,
            `Perplexity Computer stopped with event "${data.event}". Open Perplexity to see what it needs, then send a follow-up here to continue the same thread.`);
        } else {
          throw new Error("Perplexity Computer returned no usable reply");
        }
        try {
          await agents.storage.set(storageKey, JSON.stringify({
            threadId: data.threadId || threadId,
            cursor: turn.cursor,
          }));
        } catch { /* a delivered reply must not become a false failure */ }
      } catch (error) {
        if (!accepted) turn.restore();
        throw error;
      } finally {
        if (process) activeProcesses.delete(process);
      }
    },
  });
}
