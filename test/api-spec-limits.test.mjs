import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { OUTPUT_SCHEMAS } from "../dist/output-schemas.js";
import { registerTools } from "../dist/tools.js";

const tools = new Map();
registerTools({ tool: (name, description, schema) => tools.set(name, { description, schema }) }, {});

test("list_webhook_deliveries accepts the API's range of hours (1-168) and nothing outside it", () => {
  const { hours } = tools.get("list_webhook_deliveries").schema;
  for (const ok of [undefined, 1, 168]) assert.equal(hours.safeParse(ok).success, true, String(ok));
  for (const bad of [0, 169, 720]) assert.equal(hours.safeParse(bad).success, false, String(bad));
});

// GET /v1/conversations/{id}/messages: "Each page is returned oldest-first".
// GET /v1/numbers/{id}/messages: "Newest first".
test("each message history tool states the order its endpoint uses", () => {
  const schemaText = (tool) => JSON.stringify(z.toJSONSchema(OUTPUT_SCHEMAS[tool]));
  assert.match(tools.get("get_conversation_messages").description, /oldest first/);
  assert.match(schemaText("get_conversation_messages"), /oldest first/);
  assert.doesNotMatch(tools.get("get_conversation_messages").description, /newest first/i);
  assert.match(tools.get("get_messages").description, /newest first/);
  assert.match(schemaText("get_messages"), /newest first/);
});
