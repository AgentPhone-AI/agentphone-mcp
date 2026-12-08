#!/usr/bin/env node
/**
 * Bundle the entrypoint into a single self-contained dist/index.js.
 *
 * Why: `npx -y agentphone-mcp` (stdio) only ever runs the stdio path, but the
 * unbundled package pulled mcp-use — and through it ioredis and @opentelemetry/*
 * — into every install (300+ MB, 336 packages). On a cold start that was a 30s
 * connect timeout and zero tools in Claude Code / Codex, so evaluators moved on.
 *
 * mcp-use and hono are loaded ONLY in HTTP mode, via dynamic import(), and never
 * on the stdio path. So we inline the stdio runtime deps (@modelcontextprotocol/
 * sdk, zod, @wakeshift/sdk) into one file and mark mcp-use/hono external. The
 * published package then declares zero runtime dependencies, and the stdio server
 * answers `initialize` in well under a second.
 *
 * HTTP mode still `await import()`s mcp-use/server + hono at runtime; the Docker
 * self-host image provides them (see Dockerfile). index.ts also prints a clear
 * message if that import fails, for anyone who runs the npm package with --http.
 *
 * Runs AFTER `tsc`, and only overwrites dist/index.js. The per-module dist/*.js
 * and type declarations tsc emits stay in place — the test suite and smoke:pack
 * import them (e.g. dist/api.js), and they are harmless extra bytes in the
 * package since bin points at the bundled dist/index.js.
 *
 * Not minified on purpose: the release-alignment check greps the built file for
 * the literal `createRequire(import.meta.url)("../package.json")` version
 * derivation, which minification renames; and the size next to removing the
 * dependency tree is a rounding error.
 */
import { build } from "esbuild";

// HTTP-only, dynamically imported, never reached on the stdio path. Marked
// external so they are not bundled; the HTTP runtime installs them.
const HTTP_ONLY_EXTERNALS = ["mcp-use", "mcp-use/server", "hono", "hono/body-limit"];

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  outfile: "dist/index.js",
  external: HTTP_ONLY_EXTERNALS,
  // Keep the shebang; esbuild preserves a leading one from the entry file.
  logLevel: "info",
});

console.log("Bundled dist/index.js (stdio deps inlined; mcp-use/hono external).");
