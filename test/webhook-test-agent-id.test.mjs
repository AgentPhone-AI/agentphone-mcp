import assert from "node:assert/strict";
import test from "node:test";
import { AgentPhoneAPI } from "../dist/api.js";

/**
 * testWebhook() must forward agentId as the ?agentId= query param so accounts
 * with 2+ agents can pick a payload agent (the API 400s otherwise). The value
 * is URL-encoded.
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
