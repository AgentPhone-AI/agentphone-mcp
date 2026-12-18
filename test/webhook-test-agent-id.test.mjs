import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { AgentPhoneAPI } from "../dist/api.js";
import { registerTools } from "../dist/tools.js";

/**
 * testWebhook() must forward agentId as the ?agentId= query param so accounts
 * with 2+ agents can pick a payload agent (the API 400s otherwise). The value
 * is URL-encoded.
 *
 * The test_webhook tool defaults scope='project' and routes through
 * testWebhook(); scope='agent' routes through testAgentWebhook() so an agent's
 * own webhook URL can be tested after set_webhook with agent_id. scope='agent'
 * without agent_id errors locally without hitting the API.
 */

async function withFetch(run) {
  const original = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push({ method: init.method, url: new URL(url) });
    return new Response(JSON.stringify({ success: true, httpStatus: 200 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    await run();
    return seen;
  } finally {
    globalThis.fetch = original;
  }
}

const api = () => new AgentPhoneAPI("https://api.example.test", "key");

test("testWebhook(agentId) sends ?agentId= on the query string", async () => {
  const seen = await withFetch(() => api().testWebhook("agt_123"));
  const req = seen.at(-1);
  assert.equal(req.method, "POST");
  assert.equal(req.url.pathname, "/v1/webhooks/test");
  assert.equal(req.url.searchParams.get("agentId"), "agt_123");
});

test("testWebhook() omits agentId when not given", async () => {
  const seen = await withFetch(() => api().testWebhook());
  const req = seen.at(-1);
  assert.equal(req.url.pathname, "/v1/webhooks/test");
  assert.equal(req.url.searchParams.has("agentId"), false);
});

test("testWebhook URL-encodes the agentId value", async () => {
  const seen = await withFetch(() => api().testWebhook("a b&c=d"));
  const req = seen.at(-1);
  // decoded back by URLSearchParams
  assert.equal(req.url.searchParams.get("agentId"), "a b&c=d");
  // raw query never splits into extra params
  assert.equal([...req.url.searchParams.keys()].length, 1);
});

// --- test_webhook tool scope routing ---

function toolHarness(apiStub) {
  const tools = new Map();
  const registrar = {
    tool(name, _description, schema, annotationsOrHandler, maybeHandler) {
      const handler = typeof annotationsOrHandler === "function" ? annotationsOrHandler : maybeHandler;
      tools.set(name, { schema, handler });
    },
  };
  registerTools(registrar, apiStub);
  return {
    call: async (name, args) => {
      const t = tools.get(name);
      return t.handler(await z.object(t.schema).parseAsync(args ?? {}));
    },
  };
}

function recordingStub() {
  const seen = [];
  return {
    seen,
    stub: {
      testWebhook: async (agentId) => {
        seen.push({ method: "testWebhook", agentId });
        return { success: true, httpStatus: 200, errorMessage: null };
      },
      testAgentWebhook: async (agentId) => {
        seen.push({ method: "testAgentWebhook", agentId });
        return { success: true, httpStatus: 200, errorMessage: null };
      },
    },
  };
}

test("test_webhook default (no scope) routes to testWebhook with agent_id forwarded", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);

  const r1 = await h.call("test_webhook", {});
  assert.deepEqual(seen.at(-1), { method: "testWebhook", agentId: undefined });
  assert.match(r1.content[0].text, /^Webhook test succeeded/);

  const r2 = await h.call("test_webhook", { agent_id: "agt_1" });
  assert.deepEqual(seen.at(-1), { method: "testWebhook", agentId: "agt_1" });
  assert.match(r2.content[0].text, /^Webhook test succeeded/);
});

test("test_webhook scope='project' behaves the same as the default", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);

  await h.call("test_webhook", { scope: "project" });
  assert.deepEqual(seen.at(-1), { method: "testWebhook", agentId: undefined });

  await h.call("test_webhook", { scope: "project", agent_id: "agt_1" });
  assert.deepEqual(seen.at(-1), { method: "testWebhook", agentId: "agt_1" });
});

test("test_webhook scope='agent' with agent_id routes to testAgentWebhook", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);
  const r = await h.call("test_webhook", { scope: "agent", agent_id: "agt_1" });
  assert.deepEqual(seen.at(-1), { method: "testAgentWebhook", agentId: "agt_1" });
  assert.match(r.content[0].text, /^Agent webhook test succeeded/);
});

test("test_webhook scope='agent' URL-encodes the agent id on the path", async () => {
  // Drive registerTools against the real API client with fetch stubbed so we can
  // see the URL the tool handler ends up requesting.
  const seen = await withFetch(async () => {
    const h = toolHarness(api());
    await h.call("test_webhook", { scope: "agent", agent_id: "a b&c=d" });
  });
  const req = seen.at(-1);
  assert.equal(req.method, "POST");
  // encodeURIComponent -> space becomes %20, & becomes %26, = becomes %3D
  assert.equal(req.url.pathname, "/v1/agents/a%20b%26c%3Dd/webhook/test");
});

test("test_webhook scope='agent' without agent_id errors locally without hitting the API", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);
  const r = await h.call("test_webhook", { scope: "agent" });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /agent_id is required when scope='agent'/);
  assert.deepEqual(seen, []);
});
