import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const cwd = dirname(fileURLToPath(import.meta.url));
const result = spawnSync(process.execPath, ["verify.mjs"], { cwd, encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
assert.equal(result.status, 0, result.stderr || result.stdout || "verify.mjs failed");
const match = result.stdout.match(/launcher verified: (\d+) UTF-8 bytes preserved as data; no shell injection/);
assert(match, `unexpected verify.mjs output: ${result.stdout}`);
assert(Number(match[1]) > 100_000, `expected >100 KB prompt, got ${match[1]} bytes`);
console.log(`large-prompt verification passed (${match[1]} UTF-8 bytes > 100 KB hostile Unicode payload)`);
