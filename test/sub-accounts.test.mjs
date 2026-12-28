import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { registerTools, withSubAccountOption } from "../dist/tools.js";
import { AgentPhoneAPI } from "../dist/api.js";
import { OUTPUT_SCHEMAS } from "../dist/output-schemas.js";

// Drive the real handlers against the real API client with fetch stubbed, so
// the test sees the exact headers each tool call sends.
async function withFetch(respond, fn) {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), method: init?.method, headers: init?.headers ?? {} });
    return new Response(JSON.stringify(respond(String(url))), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    await fn(requests);
  } finally {
    globalThis.fetch = original;
  }
}

function harness(api = new AgentPhoneAPI("https://api.example.test", "key")) {
  const tools = new Map();
  registerTools(
    {
      tool(name, description, schema, annotationsOrHandler, maybeHandler) {
        const handler = typeof annotationsOrHandler === "function" ? annotationsOrHandler : maybeHandler;
        tools.set(name, { schema, handler });
      },
    },
    api
  );
  return {
    names: () => [...tools.keys()],
    schema: (name) => tools.get(name).schema,
    call: async (name, args) => tools.get(name).handler(await z.object(tools.get(name).schema).parseAsync(args ?? {})),
  };
}

const agentsPage = { data: [], total: 0 };

test("every tool except list_sub_accounts accepts an optional sub_account_id", () => {
  const h = harness();
  for (const name of h.names()) {
    const has = "sub_account_id" in h.schema(name);
    assert.equal(has, name !== "list_sub_accounts", name);
    if (has) assert.equal(h.schema(name).sub_account_id.isOptional(), true, `${name} sub_account_id is optional`);
  }
});

test("sub_account_id is sent as X-Sub-Account-Id on every request the tool makes", async () => {
  const usage = { numbers: { used: 1, limit: 5, remaining: 4 }, stats: {} };
  const respond = (url) => (url.includes("/v1/usage") ? usage : url.includes("/webhooks") ? null : agentsPage);
  await withFetch(respond, async (requests) => {
    const r = await harness().call("account_overview", { sub_account_id: "sub_1" });
    assert.notEqual(r.isError, true);
    assert.ok(requests.length >= 4, "overview makes several requests");
    for (const req of requests) assert.equal(req.headers["X-Sub-Account-Id"], "sub_1", req.url);
  });
});

test("without sub_account_id no X-Sub-Account-Id header is sent", async () => {
  await withFetch(() => agentsPage, async (requests) => {
    await harness().call("list_agents", {});
    assert.equal(requests.length, 1);
    assert.equal("X-Sub-Account-Id" in requests[0].headers, false);
  });
});

test("sub_account_id is not forwarded to the handler as a tool argument", async () => {
  let received;
  let registered;
  const wrapped = withSubAccountOption({ tool: (...args) => { registered = args.at(-1); } });
  wrapped.tool("probe", "d", { limit: z.number() }, {}, async (args) => {
    received = args;
    return { content: [] };
  });
  await registered({ limit: 5, sub_account_id: "sub_1" });
  assert.deepEqual(received, { limit: 5 });
});

test("concurrent calls keep their own sub-account scope", async () => {
  await withFetch(() => agentsPage, async (requests) => {
    // Delay before the request is built, so every call has started (and set
    // its scope) before any of them reads it. Shared state would fail here.
    class SlowAPI extends AgentPhoneAPI {
      async listAgents(...args) {
        await new Promise((r) => setTimeout(r, 10));
        return super.listAgents(...args);
      }
    }
    const h = harness(new SlowAPI("https://api.example.test", "key"));
    await Promise.all([
      h.call("list_agents", { sub_account_id: "sub_a" }),
      h.call("list_agents", {}),
      h.call("list_agents", { sub_account_id: "sub_b" }),
    ]);
    const scopes = requests.map((r) => r.headers["X-Sub-Account-Id"] ?? null).sort();
    assert.deepEqual(scopes, [null, "sub_a", "sub_b"]);
  });
});

test("list_sub_accounts lists sub-accounts with paging info", async () => {
  const page = { data: [{ id: "sub_1", name: "Saul", parentAccountId: "acc_1", createdAt: "t" }], total: 3 };
  await withFetch(() => page, async (requests) => {
    const r = await harness().call("list_sub_accounts", { limit: 1 });
    assert.equal(requests[0].url, "https://api.example.test/v1/sub-accounts?limit=1&offset=0");
    assert.equal("X-Sub-Account-Id" in requests[0].headers, false);
    assert.equal(r.structuredContent.hasMore, true);
    assert.equal(r.structuredContent.data[0].name, "Saul");
    assert.match(r.content[0].text, /offset=1/);
  });
});

test("an empty page past the end does not claim there are no sub-accounts", async () => {
  await withFetch(() => ({ data: [], total: 3 }), async () => {
    const r = await harness().call("list_sub_accounts", { offset: 10 });
    assert.doesNotMatch(r.content[0].text, /no sub-accounts/);
  });
});

test("list_sub_accounts says so when there are none", async () => {
  await withFetch(() => ({ data: [], total: 0 }), async () => {
    const r = await harness().call("list_sub_accounts", {});
    assert.match(r.content[0].text, /no sub-accounts/);
  });
});

// A confirmation preview's retry instructions are built by a handler that
// never saw sub_account_id; without re-attaching it, "the SAME arguments plus
// confirm=true" would purchase on the PARENT account.
test("a buy_number preview under a sub-account tells the agent to keep sub_account_id", async () => {
  await withFetch(() => ({}), async (requests) => {
    const r = await harness().call("buy_number", { sub_account_id: "sub_1" });
    assert.equal(requests.length, 0, "a preview makes no API request");
    assert.equal(r.structuredContent.confirmationRequired, true);
    assert.equal(r.structuredContent.sub_account_id, "sub_1");
    assert.match(r.content.at(-1).text, /sub_account_id="sub_1"/);
  });
});

test("a confirmed buy_number that keeps sub_account_id purchases in the sub-account", async () => {
  const bought = { id: "num_1", phoneNumber: "+14155550001", country: "US", status: "active" };
  await withFetch(() => bought, async (requests) => {
    const r = await harness().call("buy_number", { sub_account_id: "sub_1", confirm: true });
    assert.notEqual(r.isError, true);
    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /\/v1\/numbers/);
    assert.equal(requests[0].headers["X-Sub-Account-Id"], "sub_1");
  });
});

test("a buy_number preview without a sub-account does not mention sub_account_id", async () => {
  await withFetch(() => ({}), async () => {
    const r = await harness().call("buy_number", {});
    assert.equal(r.structuredContent.confirmationRequired, true);
    assert.equal("sub_account_id" in r.structuredContent, false);
    assert.doesNotMatch(r.content.at(-1).text, /sub_account_id/);
  });
});

// A connection authorized while the dashboard was switched into a sub-account
// is bound to that sub-account. The API still lists the whole family, but every
// ID except its own 403s, so the tool must not hand the others out (AGE-308).
const own = { id: "sub_1", name: "Personal-Internal", parentAccountId: "acc_1", createdAt: "t" };
const sibling = { id: "sub_2", name: "Sibling", parentAccountId: "acc_1", createdAt: "t" };

test("a sub-account connection lists only itself and says to omit sub_account_id", async () => {
  // Its own row is on another page: the answer must not depend on paging.
  await withFetch(() => ({ data: [sibling], total: 2, currentAccount: own }), async () => {
    const r = await harness().call("list_sub_accounts", { limit: 1 });
    assert.deepEqual(r.structuredContent, { data: [own], total: 1, hasMore: false, currentAccount: own });
    assert.doesNotMatch(r.content[0].text, /sub_2|Sibling/);
    assert.match(r.content[0].text, /already scoped to sub-account "Personal-Internal" \(sub_1\)\. Omit sub_account_id/);
    assert.equal(OUTPUT_SCHEMAS.list_sub_accounts.safeParse(r.structuredContent).success, true);
  });
});

test("a sub-account connection with no account name still lists itself", async () => {
  await withFetch(() => ({ data: [], total: 1, currentAccount: { ...own, name: null } }), async () => {
    const r = await harness().call("list_sub_accounts", {});
    assert.equal(r.structuredContent.data[0].name, "Sub-account");
    assert.doesNotMatch(r.content[0].text, /"null"/);
    assert.equal(OUTPUT_SCHEMAS.list_sub_accounts.safeParse(r.structuredContent).success, true);
  });
});

test("a sub-account connection's second page is empty", async () => {
  await withFetch(() => ({ data: [], total: 2, currentAccount: own }), async () => {
    const r = await harness().call("list_sub_accounts", { offset: 5 });
    assert.deepEqual(r.structuredContent.data, []);
    assert.equal(r.structuredContent.hasMore, false);
  });
});

test("a main-account connection still lists every sub-account", async () => {
  const currentAccount = { id: "acc_1", name: null, parentAccountId: null, createdAt: "t" };
  await withFetch(() => ({ data: [own, sibling], total: 2, currentAccount }), async () => {
    const r = await harness().call("list_sub_accounts", {});
    assert.deepEqual(r.structuredContent, { data: [own, sibling], total: 2, hasMore: false, currentAccount });
    assert.doesNotMatch(r.content[0].text, /already scoped/);
    assert.equal(OUTPUT_SCHEMAS.list_sub_accounts.safeParse(r.structuredContent).success, true);
  });
});
