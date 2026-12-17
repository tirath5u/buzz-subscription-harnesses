// Local verification, no Perplexity account or credits used.
// 1. The runner embedded in manifest.json is byte-identical to runner.mjs.
// 2. runner.mjs speaks MCP JSON-RPC to a mock server: models_list, a send
//    with model+effort, a timeout event, then read_thread polling.
// 3. plugin.js registers the harness and a run() turn passes the selected
//    model through and posts the reply.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// 1. Embedded runner matches runner.mjs
const manifest = JSON.parse(readFileSync(join(here, "manifest.json"), "utf8"));
const args = manifest.host.processes[0].args;
assert.ok(args.length <= 16, `host process argv has ${args.length} entries, Buzz allows at most 16`);
const b64 = args
  .map((arg) => arg.match(/\$b\+?='([A-Za-z0-9+/=]+)'/)?.[1] || "")
  .join("");
assert.ok(b64.length > 1000, "manifest embeds the runner");
assert.equal(
  Buffer.from(b64, "base64").toString("utf8"),
  readFileSync(join(here, "runner.mjs"), "utf8"),
  "embedded runner is byte-identical to runner.mjs",
);
console.log("ok 1 - manifest embeds runner.mjs byte for byte");

// 2. Runner against a mock MCP server
const dir = mkdtempSync(join(tmpdir(), "buzz-perplexity-verify-"));
const mockPath = join(dir, "mock-mcp.mjs");
writeFileSync(mockPath, `
import { createInterface } from "node:readline";
let sendCalls = 0;
const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\\n");
const tool = (structured, text) => ({
  content: [{ type: "text", text: text ?? JSON.stringify(structured) }],
  structuredContent: structured,
});
createInterface({ input: process.stdin }).on("line", (line) => {
  const msg = JSON.parse(line);
  if (msg.method === "initialize") return reply(msg.id, { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "mock", version: "0" } });
  if (msg.method !== "tools/call") return;
  const { name, arguments: a } = msg.params;
  if (name === "models_list") return reply(msg.id, tool({
    default_mode: "standard", default_model: "anthropic/claude-sonnet-5-5",
    modes: [{ id: "standard", model: "anthropic/claude-sonnet-5-5", effort: "medium" }],
    models: [
      { id: "anthropic/claude-sonnet-5-5", label: "Claude Sonnet 5.5", efforts: ["low", "medium", "high"], default_effort: "medium" },
      { id: "xai/grok-4-7", label: "Grok 4.7", efforts: ["low", "high"], default_effort: "low", fast: true },
    ],
  }));
  if (name === "usage_get") return reply(msg.id, tool({ event: "complete" }, "900 credits remaining"));
  if (name === "call_perplexity_computer") {
    sendCalls += 1;
    if (a.model !== "xai/grok-4-7" || a.effort !== "high") {
      return reply(msg.id, { isError: true, content: [{ type: "text", text: "wrong model/effort: " + JSON.stringify(a) }] });
    }
    if (!a.message.includes("hostile $(Remove-Item) \\u2603")) {
      return reply(msg.id, { isError: true, content: [{ type: "text", text: "prompt mangled" }] });
    }
    return reply(msg.id, tool({ event: "timeout", task_status: "working", thread_id: "t-1", request_id: "r-1" }, ""));
  }
  if (name === "read_thread") {
    if (a.thread_id !== "t-1" || a.request_id !== "r-1") {
      return reply(msg.id, { isError: true, content: [{ type: "text", text: "wrong thread" }] });
    }
    return reply(msg.id, tool(
      { event: "complete", task_status: "completed", thread_id: "t-1", request_id: "r-1" },
      "Mock answer from Grok.",
    ));
  }
  return reply(msg.id, { isError: true, content: [{ type: "text", text: "unknown tool " + name }] });
});
`);

function runRunner(envelope) {
  return new Promise((resolve, reject) => {
    const envelopePath = join(dir, `envelope-${Math.random()}.json`);
    writeFileSync(envelopePath, JSON.stringify(envelope));
    const child = spawn(process.execPath, [join(here, "runner.mjs"), envelopePath], {
      env: {
        ...process.env,
        BUZZ_PERPLEXITY_MCP_COMMAND: process.execPath,
        BUZZ_PERPLEXITY_MCP_ARGS_JSON: JSON.stringify([mockPath]),
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("error", reject);
    child.on("exit", (code) => resolve({ code, stdout, stderr }));
  });
}

const models = await runRunner({ command: "models" });
assert.equal(models.code, 0, models.stderr);
const modelsData = JSON.parse(models.stdout.trim());
assert.equal(modelsData.structured.models.length, 2);
assert.equal(modelsData.structured.models[1].id, "xai/grok-4-7");
console.log("ok 2 - models_list returns the account model list");

const sent = await runRunner({
  command: "send",
  message: "hostile $(Remove-Item) \u2603 prompt",
  model: "xai/grok-4-7",
  effort: "high",
  waitSeconds: 120, pollMs: 100,
});
assert.equal(sent.code, 0, sent.stderr);
const sentData = JSON.parse(sent.stdout.trim());
assert.equal(sentData.text, "Mock answer from Grok.");
assert.equal(sentData.threadId, "t-1");
console.log("ok 3 - send passes model+effort, survives a timeout event, polls read_thread, returns the answer");

// 3. Plugin registration and a full turn with a mock host
const { apply } = await import(new URL("./plugin.js", import.meta.url));
let registered;
const replies = [];
const envelopes = [];
const storage = new Map();
const ctx = {
  react: {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: (init) => [typeof init === "function" ? init() : init, () => {}],
    useEffect: () => {},
  },
  effect: () => {},
  settingsCards: { register: () => {} },
  host: {
    spawn: async (id, handlers) => {
      assert.equal(id, "perplexity");
      return {
        end: async (input) => {
          const envelope = JSON.parse(input);
          envelopes.push(envelope);
          handlers.onStdout(JSON.stringify({
            ok: true,
            text: "Plugin-level mock answer.",
            structured: { event: "complete", thread_id: "t-9" },
            threadId: "t-9",
            event: "complete",
            taskStatus: "completed",
          }) + "\n");
        },
        exited: Promise.resolve(0),
        kill: async () => {},
      };
    },
  },
  agents: {
    register: (harness) => { registered = harness; },
    storage: {
      read: async (key) => storage.get(key) ?? null,
      set: async (key, value) => { storage.set(key, value); },
    },
    harness: {
      conversation: async () => ({ key: "thread-1" }),
      systemPrompt: async () => "SYSTEM",
      turnPrompt: async () => ({ text: "TURN", cursor: "c-1", restore: () => {} }),
      reply: async (agent, conversation, text) => { replies.push(text); },
    },
  },
};
apply(ctx);
assert.equal(registered.id, "perplexity-computer-subscription");
await registered.run({
  agent: { key: "agent-1" },
  config: { selection: "model:xai/grok-4-7", effort: "high", scope: "thread" },
  signal: new AbortController().signal,
  acknowledged: () => {},
  interruptible: () => {},
});
assert.equal(envelopes.length, 1);
assert.equal(envelopes[0].model, "xai/grok-4-7");
assert.equal(envelopes[0].effort, "high");
assert.ok(envelopes[0].message.includes("SYSTEM"));
assert.deepEqual(replies, ["Plugin-level mock answer."]);
assert.equal(JSON.parse([...storage.values()][0]).threadId, "t-9");
console.log("ok 4 - plugin turn passes the selected model and posts the reply");

console.log("\nAll verification checks passed.");
