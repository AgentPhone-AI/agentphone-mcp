import test from "node:test";
import assert from "node:assert/strict";
import { notFoundHint } from "../dist/tools.js";

test("404 hint follows the most specific resource in the path", () => {
  assert.match(notFoundHint("/v1/agents/agent_123/numbers/number_456"), /list_numbers/);
  assert.match(notFoundHint("/v1/agents/agent_123"), /list_agents/);
  assert.match(notFoundHint("/v1/conversations/conv_1/messages/msg_9"), /get_messages/);
  assert.match(notFoundHint("/v1/sub-accounts/sub_9"), /list_sub_accounts/);
  assert.match(notFoundHint("/v1/agents/agent_123/webhook"), /get_webhook/);
});

test("404 hint is empty when the path names no known resource", () => {
  assert.equal(notFoundHint("/v1/unknown/thing"), "");
});
