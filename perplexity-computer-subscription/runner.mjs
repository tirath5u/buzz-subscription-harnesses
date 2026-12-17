// One-shot MCP client for Perplexity Computer.
// Reads one JSON envelope from the file named in argv[2], talks JSON-RPC over
// stdio to `mcp-remote` (which owns the OAuth sign-in to Perplexity and token
// storage), and prints exactly one JSON line to stdout.
// No API key, no cookies: authentication is Perplexity's official OAuth flow
// for the Computer MCP server, completed by the user in their browser.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const MCP_URL = "https://www.perplexity.ai/rest/computer/mcp";

function fail(message, extra = {}) {
  process.stdout.write(JSON.stringify({ ok: false, error: String(message), ...extra }) + "\n");
  process.exit(1);
}

let envelope;
try {
  envelope = JSON.parse(readFileSync(process.argv[2], "utf8"));
} catch (error) {
  fail(`Could not read request envelope: ${error.message}`);
}

const command = envelope.command;
if (!["models", "usage", "send"].includes(command)) fail(`Unsupported command: ${command}`);

const waitSeconds = Math.max(60, Math.min(900, Number(envelope.waitSeconds) || 600));
const deadline = Date.now() + waitSeconds * 1000;

// Test hook: verify.mjs points this at a local mock MCP server. In normal use
// neither variable is set and the official endpoint is used through npx.
const overrideCommand = process.env.BUZZ_PERPLEXITY_MCP_COMMAND;
const overrideArgs = process.env.BUZZ_PERPLEXITY_MCP_ARGS_JSON
  ? JSON.parse(process.env.BUZZ_PERPLEXITY_MCP_ARGS_JSON)
  : null;
const siblingNpx = join(dirname(process.execPath), process.platform === "win32" ? "npx.cmd" : "npx");
const childCommand = overrideCommand || (existsSync(siblingNpx) ? siblingNpx : (process.platform === "win32" ? "npx.cmd" : "npx"));
const childArgs = overrideArgs || [
  "-y",
  "mcp-remote@latest",
  MCP_URL,
  "--transport",
  "http-only",
  "--auth-timeout",
  "300",
];

const child = spawn(childCommand, childArgs, {
  stdio: ["pipe", "pipe", "pipe"],
  shell: process.platform === "win32" && !overrideCommand,
  env: { ...process.env },
});

let stderrTail = "";
child.stderr.setEncoding("utf8");
child.stderr.on("data", (chunk) => {
  stderrTail = (stderrTail + chunk).slice(-4000);
});

let nextId = 1;
const pending = new Map();
let buffer = "";
child.stdout.setEncoding("utf8");
child.stdout.on("data", (chunk) => {
  buffer += chunk;
  let index;
  while ((index = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (!line) continue;
    let message;
    try { message = JSON.parse(line); } catch { continue; }
    if (message.id !== undefined && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message || JSON.stringify(message.error)));
      else resolve(message.result);
    } else if (message.method && message.id !== undefined) {
      // Server-initiated request. We cannot ask the Buzz user mid-call, so
      // decline elicitation (questions/approvals surface as events instead)
      // and answer ping.
      const result = message.method === "ping" ? {} : { action: "decline" };
      send({ jsonrpc: "2.0", id: message.id, result });
    }
  }
});

function send(message) {
  child.stdin.write(JSON.stringify(message) + "\n");
}

function request(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for ${method}`));
    }, Math.max(1000, deadline - Date.now()));
    pending.set(id, {
      resolve: (value) => { clearTimeout(timer); resolve(value); },
      reject: (error) => { clearTimeout(timer); reject(error); },
    });
    send({ jsonrpc: "2.0", id, method, params });
  });
}

child.on("error", (error) => fail(`Could not start the MCP bridge (${childCommand}): ${error.message}`));
child.on("exit", (code) => {
  for (const { reject } of pending.values()) {
    reject(new Error(`MCP bridge exited with code ${code}. ${stderrTail.trim()}`));
  }
  pending.clear();
});

function toolText(result) {
  const blocks = Array.isArray(result?.content) ? result.content : [];
  return blocks
    .filter((block) => block && block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

function structured(result) {
  if (result?.structuredContent && typeof result.structuredContent === "object") {
    return result.structuredContent;
  }
  try { return JSON.parse(toolText(result)); } catch { return {}; }
}

async function callTool(name, args) {
  return request("tools/call", { name, arguments: args });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "buzz-perplexity-computer", version: "1.0.0" },
  });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });

  let result;
  if (command === "models") {
    result = await callTool("models_list", {});
  } else if (command === "usage") {
    result = await callTool("usage_get", {});
  } else {
    const args = { message: String(envelope.message || "") };
    if (envelope.threadId) args.thread_id = String(envelope.threadId);
    if (envelope.model) {
      args.model = String(envelope.model);
      if (envelope.effort) args.effort = String(envelope.effort);
    } else if (envelope.mode) {
      args.mode = String(envelope.mode);
    }
    if (envelope.incognito && !args.thread_id) args.incognito = true;
    result = await callTool("call_perplexity_computer", args);

    // The server waits about two minutes, then returns a timeout event while
    // the task keeps running. Poll read_thread (never re-send the message)
    // until it completes, needs input, or our wait budget runs out.
    let data = structured(result);
    while (
      (data.event === "timeout" || data.task_status === "working") &&
      data.thread_id &&
      Date.now() < deadline
    ) {
      await sleep(Math.max(100, Math.min(60000, Number(envelope.pollMs) || 15000)));
      const polled = await callTool("read_thread", {
        thread_id: data.thread_id,
        ...(data.request_id ? { request_id: data.request_id } : {}),
      });
      result = polled;
      data = structured(polled);
      if (data.event && data.event !== "timeout" && data.task_status !== "working") break;
    }
  }

  const data = structured(result);
  const text = toolText(result) || (typeof data.text === "string" ? data.text : "");
  process.stdout.write(JSON.stringify({
    ok: result?.isError !== true,
    text,
    structured: data,
    threadId: data.thread_id || "",
    requestId: data.request_id || "",
    event: data.event || "",
    taskStatus: data.task_status || "",
  }) + "\n");
  child.kill();
  process.exit(result?.isError === true ? 1 : 0);
} catch (error) {
  child.kill();
  fail(error.message, { stderr: stderrTail.trim().slice(-1000) });
}
