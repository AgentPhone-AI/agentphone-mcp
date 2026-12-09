#!/usr/bin/env node
/**
 * Bundle the `npx agentphone-mcp` entry point (dist/cli.js) into one file with
 * no runtime dependencies (AGE-254).
 *
 * Before, a cold `npx -y agentphone-mcp` installed ~336 packages (>300 MB),
 * mostly through mcp-use, and took longer than the 30 s stdio connection timeout
 * that Claude Code and Codex enforce, so clients saw no tools. stdio only needs
 * the MCP SDK, zod, and our own code, so those are bundled in and the package
 * ships with no `dependencies`.
 *
 * The HTTP transport (mcp-use, hono) stays external. It's loaded lazily in
 * HTTP mode only; the hosted server runs the unbundled tsc build
 * (dist/index.js) from the Docker image, which installs them.
 */
import { build } from "esbuild";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

await build({
  entryPoints: [join(root, "src/index.ts")],
  outfile: join(root, "dist/cli.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  external: ["mcp-use", "mcp-use/*", "hono", "hono/*"],
  // Some bundled dependencies (ajv) are CommonJS and call require().
  banner: {
    js: 'import { createRequire as __agentphoneCreateRequire } from "node:module";\nconst require = __agentphoneCreateRequire(import.meta.url);',
  },
  legalComments: "none",
  logLevel: "warning",
});
