import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { AgentPhoneAPI } from "../dist/api.js";
import { registerTools } from "../dist/tools.js";

/**
 * POST /v1/webhooks/test accepts an optional JSON body with from, to, message,
 * and channel. testWebhook() must forward them when the caller sets any,
 * keep the agentId query param alongside, and stay body-less otherwise so the
 * default-sample path on the server remains byte-identical to the previous
 * version.
 */

async function withFetch(run) {
  const original = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push({
      method: init.method,
      url: new URL(url),
      bodyText: typeof init.body === "string" ? init.body : null,
    });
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

test("testWebhook() with no payload sends no body (byte-identical to the prior version)", async () => {
  const seen = await withFetch(() => api().testWebhook());
  const req = seen.at(-1);
  assert.equal(req.method, "POST");
  assert.equal(req.url.pathname, "/v1/webhooks/test");
  assert.equal(req.bodyText, null);
});

test("testWebhook() with an empty payload object still sends no body", async () => {
  const seen = await withFetch(() => api().testWebhook(undefined, {}));
  const req = seen.at(-1);
  assert.equal(req.bodyText, null);
});

test("testWebhook(agentId) with no payload still sends ?agentId= and no body", async () => {
  const seen = await withFetch(() => api().testWebhook("agt_123"));
  const req = seen.at(-1);
  assert.equal(req.url.searchParams.get("agentId"), "agt_123");
  assert.equal(req.bodyText, null);
});

test("testWebhook() with all four fields sends them as a JSON body", async () => {
  const payload = {
    from: "+15550001111",
    to: "+15550002222",
    message: "hello from the sdk test",
    channel: "imessage",
  };
  const seen = await withFetch(() => api().testWebhook(undefined, payload));
  const req = seen.at(-1);
  assert.equal(req.url.pathname, "/v1/webhooks/test");
  assert.equal(req.url.searchParams.has("agentId"), false);
  assert.deepEqual(JSON.parse(req.bodyText), payload);
});

test("testWebhook(agentId, payload) sends both the query param and the body", async () => {
  const payload = { message: "just a message" };
  const seen = await withFetch(() => api().testWebhook("agt_456", payload));
  const req = seen.at(-1);
  assert.equal(req.url.searchParams.get("agentId"), "agt_456");
  assert.deepEqual(JSON.parse(req.bodyText), payload);
});

test("testWebhook() with only one override sends only that field in the body", async () => {
  const seen = await withFetch(() =>
    api().testWebhook(undefined, { channel: "whatsapp" })
  );
  const req = seen.at(-1);
  assert.deepEqual(JSON.parse(req.bodyText), { channel: "whatsapp" });
});

test("testWebhook() payload of only undefined fields still sends no body", async () => {
  // A TypeScript caller might build the payload incrementally and leave
  // every field at `undefined`. That must not change the wire format.
  const seen = await withFetch(() =>
    api().testWebhook(undefined, { from: undefined, to: undefined })
  );
  const req = seen.at(-1);
  assert.equal(req.bodyText, null);
});

// --- test_webhook tool-level routing ---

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
      testWebhook: async (agentId, payload) => {
        seen.push({ agentId, payload });
        return { success: true, httpStatus: 200, errorMessage: null };
      },
    },
  };
}

test("test_webhook tool forwards from/to/message/channel to the API client", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);
  const r = await h.call("test_webhook", {
    from: "+15550001111",
    to: "+15550002222",
    message: "testing my iMessage handler",
    channel: "imessage",
  });
  assert.equal(r.structuredContent.success, true);
  assert.deepEqual(seen.at(-1), {
    agentId: undefined,
    payload: {
      from: "+15550001111",
      to: "+15550002222",
      message: "testing my iMessage handler",
      channel: "imessage",
    },
  });
});

test("test_webhook tool forwards an agent_id alongside overrides", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);
  await h.call("test_webhook", { agent_id: "agt_1", channel: "whatsapp" });
  assert.deepEqual(seen.at(-1), {
    agentId: "agt_1",
    payload: { channel: "whatsapp" },
  });
});

test("test_webhook tool with no overrides passes no override fields", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);
  await h.call("test_webhook", {});
  assert.deepEqual(seen.at(-1), { agentId: undefined, payload: {} });
});

test("test_webhook tool rejects an invalid 'from' before calling the API", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);
  // zod's parseAsync throws on invalid input; the real server catches this
  // and reports it as an input error. Either way, no API call must happen.
  await assert.rejects(
    () => h.call("test_webhook", { from: "not-a-number" }),
    /from/
  );
  assert.deepEqual(seen, []);
});

test("test_webhook tool rejects an invalid 'channel' before calling the API", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);
  await assert.rejects(
    () => h.call("test_webhook", { channel: "fax" }),
    /channel/
  );
  assert.deepEqual(seen, []);
});

test("test_webhook tool rejects a message over 1600 characters", async () => {
  const { seen, stub } = recordingStub();
  const h = toolHarness(stub);
  await assert.rejects(
    () => h.call("test_webhook", { message: "x".repeat(1601) }),
    /message/
  );
  assert.deepEqual(seen, []);
});
