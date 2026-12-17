import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const manifest = JSON.parse(readFileSync(new URL("./manifest.json", import.meta.url), "utf8"));
const launcher = manifest.host.processes.find((entry) => entry.id === "muse");
assert(launcher, "muse process declaration missing");

const found = spawnSync("uv", ["python", "find"], { encoding: "utf8" });
assert.equal(found.status, 0, found.stderr || "uv python find failed");
const python = found.stdout.trim().split(/\r?\n/).at(-1);
assert(python, "Python path missing");

const dir = mkdtempSync(join(tmpdir(), "buzz-muse-launcher-"));
const pkg = join(dir, "muse_cli");
mkdirSync(pkg);
writeFileSync(join(pkg, "__init__.py"), '__version__ = "test"\n');
writeFileSync(join(pkg, "cli.py"), String.raw`
import json, sys

def main():
    cmd = sys.argv[1]
    if cmd == "status":
        print(json.dumps({"vm_id": "vm-test", "sessions": 1}))
    elif cmd == "session-start":
        print(json.dumps({"session_id": "session-test", "args": sys.argv[2:]}))
    elif cmd == "send":
        text = sys.argv[2]
        print(json.dumps({"sent": True, "reply": {"text": text}, "args": sys.argv[3:]}, ensure_ascii=False))
    else:
        raise SystemExit(2)
`);

const marker = resolve(".muse-launcher-injection-marker");
rmSync(marker, { force: true });
const hostile = `spaces "quotes"; $(Set-Content -LiteralPath '${marker}' -Value pwned) & Unicode 🐝`;
const large = `BEGIN\n${hostile}\n${"large prompt 🐝 ; $() & %PATH%\n".repeat(4000)}END`;
assert(Buffer.byteLength(large, "utf8") > 32768);
const env = { ...process.env, BUZZ_MUSE_TEST: "1", MUSE_CLI_PYTHON: python, PYTHONPATH: dir };

function run(payload) {
  return spawnSync(launcher.program, launcher.args, {
    input: JSON.stringify(payload), encoding: "utf8", env, maxBuffer: 4 * 1024 * 1024,
  });
}

try {
  const diag = run({ command: "diagnose" });
  assert.equal(diag.status, 0, diag.stderr);
  assert.equal(JSON.parse(diag.stdout.trim()).version, "test");

  const status = run({ command: "status" });
  assert.equal(status.status, 0, status.stderr);
  assert.equal(JSON.parse(status.stdout.trim()).vm_id, "vm-test");

  const started = run({ command: "session-start", title: hostile });
  assert.equal(started.status, 0, started.stderr);
  assert.equal(JSON.parse(started.stdout.trim()).session_id, "session-test");

  const sent = run({ command: "send", text: large, thread: "session-test", wait: 180 });
  assert.equal(sent.status, 0, sent.stderr);
  const parsed = JSON.parse(sent.stdout.trim());
  assert.equal(parsed.reply.text, large, "large prompt was changed or truncated");
  assert.deepEqual(parsed.args, ["--thread", "session-test", "--wait", "180"]);
  assert(!existsSync(marker), "prompt text was interpreted by PowerShell");
  console.log(`launcher verified: ${Buffer.byteLength(large, "utf8")} UTF-8 bytes preserved as data; no shell injection`);
} finally {
  rmSync(marker, { force: true });
  rmSync(dir, { recursive: true, force: true });
}
