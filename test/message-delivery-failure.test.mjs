import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { AgentPhoneAPI } from "../dist/api.js";
import { OUTPUT_SCHEMAS } from "../dist/output-schemas.js";
import { registerTools } from "../dist/tools.js";

// send_message only reports that the API accepted a message. Whether it was
// delivered shows up later in the message history, so the history tools must say
// when it was not.

async function run(tool, args, body) {
  const handlers = new Map();
  registerTools(
    { tool: (name, _d, _s, a, h) => handlers.set(name, h ?? a) },
    new AgentPhoneAPI("https://example.test", "key")
  );
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status: 200 });
  try {
    const result = await handlers.get(tool)(args);
    assert.equal(result.isError, undefined);
    OUTPUT_SCHEMAS[tool].parse(result.structuredContent);
    return result.content[0].text;
  } finally {
    globalThis.fetch = original;
  }
}

const base = { body: "hi", direction: "outbound", receivedAt: "t" };
const numberMessage = (m) => ({ id: "m1", from_: "+14155550001", to: "+14155550002", ...base, ...m });
const threadMessage = (m) => ({ id: "m1", fromNumber: "+14155550001", toNumber: "+14155550002", ...base, ...m });
const conversation = (m) => ({
  id: "conv_1", agentId: null, phoneNumberId: "num_1", phoneNumber: "+14155550001",
  participant: "+14155550002", lastMessageAt: "t", messageCount: 1, metadata: null, createdAt: "t",
  messages: [threadMessage(m)],
});

const TOOLS = [
  ["get_messages", { number_id: "num_1", limit: 50 }, (m) => ({ data: [numberMessage(m)], hasMore: false })],
  ["get_conversation", { conversation_id: "conv_1", message_limit: 50 }, conversation],
  ["get_conversation_messages", { conversation_id: "conv_1", limit: 50 }, (m) => ({ data: [threadMessage(m)], hasMore: false })],
];

for (const [tool, args, respond] of TOOLS) {
  test(`${tool} marks a failed message with its reason`, async () => {
    const text = await run(tool, args, respond({ status: "failed", failureReason: "Blocked by carrier" }));
    assert.match(text, /: hi \[FAILED: Blocked by carrier\]/);
  });

  test(`${tool} marks a failed message that has no reason`, async () => {
    const text = await run(tool, args, respond({ status: "failed", failureReason: null }));
    assert.match(text, /: hi \[FAILED\]/);
  });

  test(`${tool} leaves messages that did not fail unmarked`, async () => {
    for (const status of ["sent", "delivered", "received", null, undefined]) {
      const text = await run(tool, args, respond({ status, failureReason: null }));
      assert.doesNotMatch(text, /FAILED/, `status ${status}`);
    }
  });
}

for (const [tool, args, respond] of TOOLS.slice(1)) {
  test(`${tool} includes the error code, even when it is the only sign of failure`, async () => {
    const both = await run(tool, args, respond({ status: "failed", failureReason: "Blocked by carrier", errorCode: "30007" }));
    assert.match(both, /\[FAILED: Blocked by carrier, code 30007\]/);
    const codeOnly = await run(tool, args, respond({ errorCode: "30007" }));
    assert.match(codeOnly, /\[FAILED: code 30007\]/);
  });
}

test("the output schemas declare the delivery fields", () => {
  for (const [tool, field] of [["get_messages", "data"], ["get_conversation", "messages"], ["get_conversation_messages", "data"]]) {
    const schema = JSON.stringify(z.toJSONSchema(OUTPUT_SCHEMAS[tool].shape[field]));
    for (const name of ["status", "failureReason", "errorCode"]) assert.match(schema, new RegExp(`"${name}":`), `${tool}.${name}`);
  }
});
