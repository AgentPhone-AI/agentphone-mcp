import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { AgentPhoneAPI } from "../dist/api.js";
import { registerTools } from "../dist/tools.js";

// Once the API has a request, losing the reply says nothing about whether the
// call was placed or the text sent. These run the real handlers and client
// against a local server that takes the request and then answers badly.

const WRITES = {
  make_call: { agent_id: "agt_1", to_number: "+14155550123", confirm: true },
  make_conversation_call: { agent_id: "agt_1", to_number: "+14155550123", topic: "hi", confirm: true },
  send_message: { agent_id: "agt_1", to_number: "+14155550123", body: "hi", confirm: true },
  buy_number: { country: "US", confirm: true },
};
const REPEATABLE = {
  end_call: { call_id: "call_1" }, // a POST, but ending a finished call is a no-op
  get_call: { call_id: "call_1" },
};

const status = (code, body) => (_req, res) => res.writeHead(code).end(JSON.stringify(body));
const NO_REPLY = {
  "connection dropped before the reply": (req) => req.socket.destroy(),
  "connection dropped during the reply": (req, res) => {
    res.writeHead(200, { "content-length": "500" }).write('{"id":');
    setTimeout(() => req.socket.destroy(), 20);
  },
  "reply that isn't JSON": (_req, res) => res.writeHead(200).end("<html></html>"),
};
const SERVER_ERROR = {
  500: status(500, { detail: "Internal error" }),
  502: status(502, { detail: "Upstream error" }),
  503: status(503, { detail: "Unavailable" }),
  504: status(504, { detail: "Upstream timeout" }),
};

/** Call one tool against a server that answers with `reply`. */
async function callTool(name, args, reply) {
  let requests = 0;
  const server = createServer((req, res) => {
    requests++;
    req.resume().on("end", () => reply(req, res));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const handlers = {};
    const api = new AgentPhoneAPI(`http://127.0.0.1:${server.address().port}`, "key");
    registerTools({ tool: (tool, ...rest) => { handlers[tool] = rest.at(-1); } }, api);
    const result = await handlers[name](args);
    return { requests, isError: result.isError, text: result.content[0].text };
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

for (const [what, reply] of Object.entries({ ...NO_REPLY, ...SERVER_ERROR })) {
  test(`${what}: a write is reported as unknown, not as failed`, async () => {
    for (const [name, args] of Object.entries(WRITES)) {
      const r = await callTool(name, args, reply);
      assert.equal(r.isError, true, name);
      assert.equal(r.requests, 1, `${name} must not retry by itself`);
      assert.match(r.text, /outcome is UNKNOWN/, name);
      assert.match(r.text, /Do NOT blindly retry/, name);
    }
  });

  test(`${what}: end_call and reads are not told to hold back`, async () => {
    for (const [name, args] of Object.entries(REPEATABLE)) {
      const r = await callTool(name, args, reply);
      assert.equal(r.isError, true, name);
      assert.doesNotMatch(r.text, /UNKNOWN/, name);
      if (what in NO_REPLY) assert.match(r.text, /safe to repeat/, name);
    }
  });
}

test("a timed-out end_call can be repeated", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new DOMException("aborted", "AbortError"); });
  const r = await callTool("end_call", REPEATABLE.end_call, SERVER_ERROR[500]);
  assert.match(r.text, /timed out/);
  assert.match(r.text, /safe to repeat/);
  assert.doesNotMatch(r.text, /UNKNOWN/);
});

test("a dropped connection says why, not just \"fetch failed\"", async () => {
  const r = await callTool("make_call", WRITES.make_call, NO_REPLY["connection dropped before the reply"]);
  assert.match(r.text, /No usable response from the AgentPhone API \(.+\)/);
  assert.doesNotMatch(r.text, /fetch failed/);
});

test("a request the API refused is still a plain failure", async () => {
  for (const code of [400, 402, 403, 404, 422, 429]) {
    const r = await callTool("make_call", WRITES.make_call, status(code, { detail: "Refused" }));
    assert.match(r.text, /Refused/, String(code));
    assert.doesNotMatch(r.text, /UNKNOWN/, String(code));
  }
});
