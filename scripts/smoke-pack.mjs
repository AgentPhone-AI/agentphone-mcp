#!/usr/bin/env node
/**
 * Smoke-test the PACKED tarball, not the source tree (tasks#195, finding 08).
 *
 * The npm 0.8.0 regression — detach_number returning {} from a 204 and failing
 * its output schema — only showed up in what was actually published, because the
 * fix lived on main. This packs the package exactly as `npm publish` would,
 * installs it into a clean throwaway directory, and runs the 204 detach
 * regression against the installed artifact:
 *
 *   - detachNumber must return { success: true } on a 204 No Content.
 *   - the installed package version must match package.json.
 *
 *   - the install pulls in no other packages, and the installed bin
 *     (dist/cli.js, the bundle `npx agentphone-mcp` runs) answers an MCP stdio
 *     handshake, lists its tools, and runs one tool against a stub backend
 *     (AGE-254: a cold `npx` used to install ~336 packages and miss the 30 s
 *     stdio connection timeout in Claude Code and Codex).
 *
 * Exits non-zero on any mismatch. Safe to run locally and in CI; makes no network
 * calls (fetch is stubbed; the bin talks to a loopback stub) and touches only a
 * temp dir it cleans up.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import http from "node:http";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname } from "node:path";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const expectedVersion = require(join(root, "package.json")).version;

const workdir = mkdtempSync(join(tmpdir(), "agentphone-mcp-smoke-"));
let failed = false;
const fail = (msg) => { console.error(`  ✗ ${msg}`); failed = true; };
const pass = (msg) => console.log(`  ✓ ${msg}`);

// This is a POSIX release/maintainer script: it runs in CI (ubuntu) and when a
// maintainer publishes from macOS/Linux. It is intentionally not Windows-hardened
// — invoking `npm` there hits a dead end either way (shell:true shell-parses the
// tarball path, while spawning `npm.cmd` without a shell throws EINVAL on current
// Node after CVE-2024-27980). Args are passed through execFileSync unparsed.
const npm = (args, extra = {}) =>
  execFileSync("npm", args, { cwd: workdir, stdio: ["ignore", "ignore", "inherit"], ...extra });

try {
  console.log("Packing tarball (npm pack)...");
  const packOut = execFileSync("npm", ["pack", "--pack-destination", workdir], { cwd: root, encoding: "utf8" });
  const tarball = packOut.trim().split("\n").pop().trim();
  const tarballPath = join(workdir, tarball);
  console.log(`  packed ${tarball}`);

  console.log("Installing into a clean directory...");
  // Keep stderr so a failed install reports npm's actual error, not just the
  // command line.
  npm(["init", "-y"]);
  npm(["install", tarballPath]);

  const installed = join(workdir, "node_modules", "agentphone-mcp");

  // Version provenance: the installed package must be the version we think we are
  // releasing.
  const installedVersion = require(join(installed, "package.json")).version;
  if (installedVersion === expectedVersion) pass(`installed version ${installedVersion} matches package.json`);
  else fail(`installed version ${installedVersion} != package.json ${expectedVersion}`);

  // 204 detach regression, run against the INSTALLED dist (not src).
  // Import via a file URL so the absolute path resolves on Windows too.
  const { AgentPhoneAPI } = await import(pathToFileURL(join(installed, "dist", "api.js")).href);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 204 });
  try {
    const api = new AgentPhoneAPI("http://localhost:1", "test-key");
    const result = await api.detachNumber("agt_1", "num_1");
    if (result && result.success === true) pass("detachNumber returns { success: true } on a 204 from the packed artifact");
    else fail(`detachNumber returned ${JSON.stringify(result)} on a 204 (expected { success: true })`);
  } finally {
    globalThis.fetch = realFetch;
  }

  // No dependencies: the tarball must install exactly one package. Anything
  // else here would be downloaded on every cold `npx agentphone-mcp`.
  const installedPackages = readdirSync(join(workdir, "node_modules")).filter((n) => !n.startsWith("."));
  if (installedPackages.length === 1 && installedPackages[0] === "agentphone-mcp") {
    pass("installing the tarball pulls in no other packages");
  } else {
    fail(`installing the tarball also installed: ${installedPackages.filter((n) => n !== "agentphone-mcp").join(", ")}`);
  }

  // The installed bin must serve MCP over stdio on its own: handshake, list
  // tools, and run one tool (input + output schema validation) against a stub.
  const binPath = join(installed, require(join(installed, "package.json")).bin["agentphone-mcp"]);
  const stub = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/v1/agents/voices") {
      res.end(JSON.stringify({ data: [{ voice_id: "v1", voice_name: "Smoke", provider: "p", gender: null, accent: null, preview_audio_url: null }] }));
    } else {
      res.statusCode = 404;
      res.end(JSON.stringify({ detail: "not found" }));
    }
  });
  stub.listen(0, "127.0.0.1");
  await once(stub, "listening");
  const client = new Client({ name: "smoke-pack", version: expectedVersion });
  try {
    const started = Date.now();
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [binPath],
        cwd: workdir,
        env: {
          PATH: process.env.PATH ?? "",
          AGENTPHONE_API_KEY: "smoke-test-key",
          AGENTPHONE_BASE_URL: `http://127.0.0.1:${stub.address().port}`,
        },
        stderr: "inherit",
      })
    );
    const elapsed = Date.now() - started;
    const serverVersion = client.getServerVersion()?.version;
    if (serverVersion === expectedVersion) pass(`installed bin answers initialize in ${elapsed} ms (version ${serverVersion})`);
    else fail(`installed bin reported version ${serverVersion} (expected ${expectedVersion})`);

    const { tools } = await client.listTools();
    if (tools.length > 0 && tools.some((t) => t.name === "list_voices")) pass(`installed bin lists ${tools.length} tools`);
    else fail(`installed bin listed ${tools.length} tools, without list_voices`);

    const result = await client.callTool({ name: "list_voices", arguments: {} });
    if (!result.isError && result.structuredContent?.data?.[0]?.voice_id === "v1") pass("installed bin runs list_voices against a stub backend");
    else fail(`list_voices from the installed bin returned ${JSON.stringify(result).slice(0, 300)}`);
  } finally {
    await client.close().catch(() => {});
    stub.close();
  }
} catch (e) {
  fail(`smoke test threw: ${e?.message ?? e}`);
} finally {
  try { rmSync(workdir, { recursive: true, force: true }); } catch {}
}

if (failed) {
  console.error("Packed-artifact smoke test FAILED.");
  process.exit(1);
}
console.log("Packed-artifact smoke test OK.");
