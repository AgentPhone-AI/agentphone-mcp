/**
 * Output schemas for the MCP tools.
 *
 * Each tool returns a human-readable text block AND a `structuredContent`
 * object so clients can interpret the result's fields directly. These schemas
 * describe that structured object — including a `.describe()` on every field so
 * an agent can interpret the result without guessing — and are advertised on
 * tools/list.
 *
 * Shapes mirror the AgentPhone REST responses in api.ts. Fields a tool always
 * returns are marked required; the rest stay optional, and each object is
 * `.passthrough()`, for two reasons:
 *   1. The structured payload is a faithful superset of the real result, so
 *      backend additions never break validation.
 *   2. Some tools have more than one success shape (e.g. buy_number's
 *      confirmation prompt vs. the purchased number, or get_usage's summary vs.
 *      time-series), and a permissive schema covers each without inventing a
 *      shape the server does not actually return.
 *
 * The MCP SDK validates `structuredContent` against the matching schema on
 * every successful call (error results are exempt), so these must stay aligned
 * with what the handlers return.
 */

import { z } from "zod";

// --- Reusable field groups (all optional; names/types mirror api.ts) ---

const numberFields = {
  id: z.string().optional().describe("The phone number's unique ID (use as number_id elsewhere)."),
  phoneNumber: z.string().optional().describe("The number in E.164 format, e.g. +14155550123."),
  country: z.string().optional().describe("ISO country code the number belongs to."),
  status: z.string().optional().describe("Provisioning/service status of the number."),
  agentId: z.string().nullable().optional().describe("ID of the agent this number is assigned to, or null if unassigned."),
  createdAt: z.string().optional().describe("When the number was provisioned (ISO 8601)."),
};

const agentNumber = z
  .object({
    id: z.string().optional().describe("The phone number's ID."),
    phoneNumber: z.string().optional().describe("The number in E.164 format."),
    status: z.string().optional().describe("Service status of the number."),
  })
  .passthrough()
  .describe("A phone number attached to the agent.");

const agentFields = {
  id: z.string().describe("The agent's unique ID (use as agent_id elsewhere)."),
  name: z.string().optional().describe("Human-readable agent name."),
  description: z.string().nullable().optional().describe("Free-text note about the agent's purpose."),
  voiceMode: z.string().optional().describe("'webhook' (your backend drives calls) or 'hosted' (built-in AI)."),
  systemPrompt: z.string().nullable().optional().describe("Instructions for the hosted AI on calls, or null."),
  beginMessage: z.string().nullable().optional().describe("Opening line the hosted AI speaks, or null."),
  voice: z.string().optional().describe("Voice ID the agent speaks with."),
  modelTier: z.string().optional().describe("Model quality/speed tier: turbo, balanced, max, or realtime."),
  transferNumber: z.string().nullable().optional().describe("E.164 number calls transfer to, or null if disabled."),
  voicemailMessage: z.string().nullable().optional().describe("Message the agent leaves when an outbound call reaches voicemail, or null if unset."),
  sttMode: z.string().optional().describe("Speech-to-text mode: fast or accurate."),
  ambientSound: z.string().optional().describe("Background ambience played on calls."),
  denoisingMode: z.string().optional().describe("Audio denoising mode applied to calls."),
  maxSilenceMs: z.number().optional().describe("Milliseconds of caller silence before the call ends."),
  enableMessaging: z.boolean().optional().describe("Whether the hosted agent can send/read texts mid-call."),
  enableBackchannel: z.boolean().optional().describe("Whether the agent interjects 'mhmm' while the caller speaks."),
  interruptionSensitivity: z.number().optional().describe("How readily the agent lets a caller interrupt (0-1)."),
  voiceSpeed: z.number().optional().describe("Speech rate multiplier (1 = normal)."),
  language: z.string().optional().describe("BCP-47 locale for speech, e.g. en-US."),
  createdAt: z.string().optional().describe("When the agent was created (ISO 8601)."),
  numbers: z.array(agentNumber).nullable().optional().describe("Phone numbers attached to this agent, or null if none are attached."),
};
const agentObject = z.object(agentFields).passthrough().describe("An AgentPhone agent and its configuration.");

const callFields = {
  id: z.string().describe("The call's unique ID (use as call_id in get_call)."),
  fromNumber: z.string().optional().describe("Caller number in E.164 format."),
  toNumber: z.string().optional().describe("Callee number in E.164 format."),
  direction: z.string().optional().describe("'inbound' or 'outbound'."),
  status: z.string().optional().describe("Call status, e.g. ringing, in-progress, completed, failed."),
  startedAt: z.string().optional().describe("When the call started (ISO 8601)."),
  endedAt: z.string().nullable().optional().describe("When the call ended (ISO 8601), or null if still active."),
  agentId: z.string().nullable().optional().describe("ID of the agent that handled the call, or null."),
  phoneNumberId: z.string().nullable().optional().describe("ID of the phone number used for the call, or null."),
  retellCallId: z.string().nullable().optional().describe("Provider-side call ID, or null."),
};
const transcriptEntry = z
  .object({
    id: z.string().optional().describe("Transcript turn ID."),
    transcript: z.string().optional().describe("What the human said on this turn."),
    response: z.string().nullable().optional().describe("What the agent said in response, or null."),
    createdAt: z.string().optional().describe("Timestamp of this turn (ISO 8601)."),
  })
  .passthrough()
  .describe("One human/agent turn of the call transcript.");
const callObject = z
  .object({ ...callFields, transcripts: z.array(transcriptEntry).optional().describe("Ordered transcript turns, when available.") })
  .passthrough()
  .describe("A phone call and, when available, its transcript.");

const conversationFields = {
  id: z.string().describe("The conversation's unique ID (use as conversation_id)."),
  agentId: z.string().nullable().optional().describe("ID of the agent on this thread, or null."),
  phoneNumberId: z.string().optional().describe("ID of your phone number in this thread."),
  phoneNumber: z.string().optional().describe("Your number in E.164 format."),
  participant: z.string().optional().describe("The external contact's number in E.164 format."),
  lastMessageAt: z.string().nullable().optional().describe("Time of the most recent message (ISO 8601), or null."),
  lastMessagePreview: z.string().optional().describe("Short preview of the latest message."),
  messageCount: z.number().optional().describe("Total messages in the conversation."),
  metadata: z.record(z.string(), z.unknown()).nullable().optional().describe("Custom state stored on the conversation, or null."),
  createdAt: z.string().optional().describe("When the conversation started (ISO 8601)."),
};

const contactFields = {
  id: z.string().optional().describe("The contact's unique ID (use as contact_id)."),
  phoneNumber: z.string().optional().describe("Contact's number in E.164 format."),
  name: z.string().optional().describe("Contact's name."),
  email: z.string().nullable().optional().describe("Contact's email, or null."),
  notes: z.string().nullable().optional().describe("Free-text notes about the contact, or null."),
  createdAt: z.string().optional().describe("When the contact was created (ISO 8601)."),
  updatedAt: z.string().optional().describe("When the contact was last updated (ISO 8601)."),
};

const webhookFields = {
  id: z.string().optional().describe("The webhook's unique ID."),
  url: z.string().optional().describe("Endpoint events are POSTed to."),
  secret: z.string().optional().describe("Always masked; the signing secret is never returned by a tool. Retrieve it from the AgentPhone dashboard."),
  status: z.string().optional().describe("Webhook status, e.g. active."),
  contextLimit: z.number().optional().describe("Recent messages included with each event as context."),
  createdAt: z.string().optional().describe("When the webhook was configured (ISO 8601)."),
};

const deliveryEntry = z
  .object({
    id: z.string().optional().describe("Delivery attempt ID."),
    messageId: z.string().nullable().optional().describe("Message this delivery belongs to, or null."),
    eventType: z.string().nullable().optional().describe("Event type that was delivered, or null."),
    channel: z.string().nullable().optional().describe("Channel the event came from, or null."),
    status: z.string().optional().describe("Delivery status."),
    httpStatus: z.number().nullable().optional().describe("HTTP status your endpoint returned, or null."),
    errorMessage: z.string().nullable().optional().describe("Delivery error message, or null."),
    responseBody: z.string().nullable().optional().describe("Body your endpoint returned, or null."),
    attemptCount: z.number().optional().describe("Number of delivery attempts."),
    lastAttemptAt: z.string().nullable().optional().describe("Time of the last attempt (ISO 8601), or null."),
    nextRetryAt: z.string().nullable().optional().describe("Time of the next retry (ISO 8601), or null."),
    createdAt: z.string().optional().describe("When the delivery record was created (ISO 8601)."),
  })
  .passthrough()
  .describe("One webhook delivery attempt.");

const voiceEntry = z
  .object({
    voice_id: z.string().optional().describe("Voice ID to set on an agent's voice field."),
    voice_name: z.string().optional().describe("Human-readable voice name."),
    provider: z.string().optional().describe("Voice provider."),
    gender: z.string().nullable().optional().describe("Perceived voice gender, or null when the provider doesn't supply it."),
    accent: z.string().nullable().optional().describe("Voice accent, or null when the provider doesn't supply it."),
    preview_audio_url: z.string().nullable().optional().describe("URL to a sample clip, or null."),
  })
  .passthrough()
  .describe("A voice available for agents.");

const messageEntry = z
  .object({
    id: z.string().optional().describe("Message ID."),
    from: z.string().nullable().optional().describe("Sender number (get_messages shape), or null if unknown."),
    to: z.string().nullable().optional().describe("Recipient number (get_messages shape)."),
    fromNumber: z.string().optional().describe("Sender number (conversation shape)."),
    toNumber: z.string().optional().describe("Recipient number (conversation shape)."),
    body: z.string().optional().describe("Message text."),
    direction: z.string().optional().describe("'inbound' or 'outbound'."),
    receivedAt: z.string().optional().describe("When the message was sent/received (ISO 8601)."),
  })
  .passthrough()
  .describe("A single SMS/iMessage.");

const usageNumbers = z
  .object({
    used: z.number().optional().describe("Phone numbers currently provisioned."),
    limit: z.number().optional().describe("Maximum numbers allowed."),
    remaining: z.number().optional().describe("Numbers still available to provision."),
  })
  .passthrough()
  .describe("Phone-number usage against the account limit.");

// Pagination metadata shared by list results.
const listMeta = {
  hasMore: z.boolean().optional().describe("Whether more results exist beyond this page."),
  total: z.number().optional().describe("Total matching records across all pages."),
};

// Opaque cursor continuation shared by cursor-paged message history.
const nextCursor = z
  .string()
  .nullable()
  .optional()
  .describe("Opaque cursor for the next page; pass it back as cursor. null/absent when there is no next page.");

// Completeness of a single page drawn against a larger total (used by
// account_overview to signal truncated agent/number sections).
const pageCompleteness = z
  .object({
    returned: z.number().describe("Items included in this section."),
    total: z.number().describe("Total items available across all pages."),
    hasMore: z.boolean().describe("Whether more items exist beyond what this section shows."),
  })
  .nullable();

// --- Per-tool output schemas ---

export const OUTPUT_SCHEMAS: Record<string, z.ZodTypeAny> = {
  account_overview: z
    .object({
      sectionStatus: z
        .object({
          agents: z.enum(["ok", "failed"]).describe("Whether the agents section loaded."),
          numbers: z.enum(["ok", "failed"]).describe("Whether the phone-numbers section loaded."),
          webhook: z.enum(["ok", "failed"]).describe("Whether the webhook section loaded."),
          usage: z.enum(["ok", "failed"]).describe("Whether the usage section loaded."),
        })
        .describe("Per-section load status; a 'failed' section means its data could not be loaded, not that it's empty."),
      truncation: z
        .object({
          agents: pageCompleteness.describe("Agent-page completeness, or null if agents failed to load."),
          numbers: pageCompleteness.describe("Number-page completeness, or null if numbers failed to load."),
        })
        .describe("Whether the agents/numbers sections show the full set; hasMore=true means page the rest with list_agents / list_numbers."),
      usage: usageNumbers.nullable().optional().describe("Phone-number usage; omitted if the lookup failed."),
      agents: z.array(agentObject).nullable().optional().describe("The account's agents (omitted if the lookup failed)."),
      numbers: z.array(z.object(numberFields).passthrough().describe("A phone number in the account.")).nullable().optional().describe("The account's phone numbers (omitted if the lookup failed)."),
      webhook: z
        .object({
          url: z.string().optional().describe("Project webhook URL."),
          status: z.string().optional().describe("Project webhook status."),
        })
        .passthrough()
        .nullable()
        .optional()
        .describe("Project-level webhook summary; null if none is configured, omitted if the lookup failed."),
      recentActivity: z
        .object({
          messagesLast30d: z.number().optional().describe("Messages in the last 30 days."),
          callsLast30d: z.number().optional().describe("Calls in the last 30 days."),
        })
        .passthrough()
        .optional()
        .describe("Recent 30-day activity totals."),
    })
    .passthrough()
    .describe("Snapshot of the account: usage, agents, numbers, webhook, and recent activity."),

  list_numbers: z
    .object({
      data: z.array(z.object(numberFields).passthrough().describe("A phone number in the account.")).describe("The phone numbers on this page."),
      ...listMeta,
    })
    .passthrough()
    .describe("A page of the account's phone numbers."),

  buy_number: z
    .object({
      ...numberFields,
      confirmationRequired: z.boolean().optional().describe("True when the call only previewed the purchase; re-call with confirm=true to buy."),
    })
    .passthrough()
    .describe("The purchased phone number, or a confirmation-required notice when confirm was false."),

  send_message: z
    .object({
      id: z.string().optional().describe("The sent message's ID (or the reaction's ID); absent on a confirmation preview."),
      confirmationRequired: z.boolean().optional().describe("True when the message was only previewed (confirm was not true); re-call with confirm=true to send it."),
      status: z.string().optional().describe("Delivery status of the message."),
      channel: z.string().nullable().optional().describe("Channel used: sms or imessage, or null."),
      from_number: z.string().optional().describe("Number the message was sent from."),
      to_number: z.string().optional().describe("Recipient number."),
      media_urls: z.array(z.string()).optional().describe("Media attachments sent."),
      reply_to_message_id: z.string().nullable().optional().describe("Message this was threaded under, or null."),
      reply_parent_unresolved: z.boolean().nullable().optional().describe("True if the reply parent could not be threaded."),
      reaction_type: z.string().optional().describe("Reaction applied (reaction mode only)."),
      message_id: z.string().optional().describe("Message the reaction was applied to (reaction mode only)."),
    })
    .passthrough()
    .refine((d) => d.confirmationRequired === true || typeof d.id === "string", {
      message: "a sent message/reaction must include an id; only a confirmation preview may omit it",
    })
    .describe("The sent message, the applied reaction, or a confirmation-required preview when confirm was not set."),

  check_capabilities: z
    .object({
      phoneNumber: z.string().describe("The number that was checked."),
      capabilities: z
        .object({
          imessage: z.boolean().nullable().optional().describe("Can receive iMessage (null if unknown)."),
          sms: z.boolean().nullable().optional().describe("Can receive SMS (null if unknown)."),
          rcs: z.boolean().nullable().optional().describe("Can receive RCS (null if unknown)."),
        })
        .passthrough()
        .describe("Per-channel reachability flags."),
      checkedAt: z.string().describe("When the capabilities were checked (ISO 8601)."),
    })
    .passthrough()
    .describe("The messaging channels a phone number can receive."),

  check_readiness: z
    .object({
      numberId: z.string().describe("The number that was checked."),
      phoneNumber: z.string().optional().describe("The checked number in E.164."),
      ready: z.boolean().describe("True when there are no blockers for the intended action."),
      status: z.string().optional().describe("The number's provisioning status."),
      assigned: z.boolean().optional().describe("Whether the number is attached to an agent."),
      channels: z
        .object({
          outboundSms: z.string().optional().describe("Outbound SMS state: enabled, activating, or registration_required."),
          whatsapp: z.boolean().optional().describe("Whether WhatsApp is enabled."),
          inboundCalls: z.boolean().optional().describe("Whether inbound calls are enabled."),
        })
        .passthrough()
        .describe("Per-channel capability of the number."),
      compliance: z
        .object({
          campaignStatus: z.string().optional().describe("A2P/10DLC campaign status."),
          stage: z.string().nullable().optional().describe("Registration stage, or null."),
          issue: z.record(z.string(), z.unknown()).nullable().optional().describe("Current registration issue, or null."),
        })
        .passthrough()
        .nullable()
        .describe("Account A2P/10DLC registration status; null when SMS isn't relevant or it couldn't be read."),
      recipient: z
        .object({
          phoneNumber: z.string().optional().describe("The recipient number that was checked."),
          capabilities: z.record(z.string(), z.unknown()).optional().describe("The recipient's per-channel reachability (imessage/sms/rcs)."),
        })
        .passthrough()
        .optional()
        .describe("Recipient reachability, present only when to_number was supplied on a messaging channel."),
      blockers: z.array(z.string()).describe("Hard issues that will cause the action to fail until fixed."),
      warnings: z.array(z.string()).describe("Soft issues that may cause failures."),
      nextSteps: z.array(z.string()).describe("Specific actions to resolve the blockers/warnings above."),
      notChecked: z.array(z.string()).describe("Readiness dimensions enforced at send time and not pre-checkable here (credit, concurrency)."),
    })
    .passthrough()
    .describe("Whether a number is ready to send/call, with blockers, warnings, and next steps."),

  get_messages: z
    .object({
      data: z.array(messageEntry).describe("Messages for the number, newest first."),
      ...listMeta,
      nextCursor,
    })
    .passthrough()
    .describe("A page of messages for a specific phone number."),

  list_calls: z
    .object({
      data: z.array(callObject).describe("Calls on this page."),
      ...listMeta,
      scope: z.string().describe("The scope this page was drawn from: 'account', 'agent_id=...', or 'number_id=...'."),
      appliedFilters: z
        .record(z.string(), z.string())
        .describe("The status/direction/search filters actually applied (empty object when scoped to an agent or number)."),
    })
    .passthrough()
    .describe("A page of calls, with the effective scope and applied filters."),

  get_call: callObject,

  end_call: z
    .object({
      id: z.string().optional().describe("The ended call's ID."),
      status: z.string().optional().describe("The call's resulting status after ending."),
      endedAt: z.string().nullable().optional().describe("When the call ended (ISO 8601), or null."),
      success: z.boolean().optional().describe("Whether the end request was accepted."),
    })
    .passthrough()
    .describe("Result of ending a call."),

  make_call: callObject
    .extend({
      id: z.string().optional().describe("The call's ID (absent on a confirmation preview)."),
      confirmationRequired: z.boolean().optional().describe("True when the call was only previewed (confirm was not true); re-call with confirm=true to place it."),
    })
    .refine((d) => d.confirmationRequired === true || typeof d.id === "string", {
      message: "a placed call must include an id; only a confirmation preview may omit it",
    })
    .describe("The initiated outbound call, or a confirmation-required preview when confirm was not set."),

  make_conversation_call: callObject
    .extend({
      id: z.string().optional().describe("The call's ID (absent on a confirmation preview)."),
      confirmationRequired: z.boolean().optional().describe("True when the call was only previewed (confirm was not true); re-call with confirm=true to place it."),
    })
    .refine((d) => d.confirmationRequired === true || typeof d.id === "string", {
      message: "a placed call must include an id; only a confirmation preview may omit it",
    })
    .describe("The call (with transcript turns when available), or a confirmation-required preview when confirm was not set."),

  list_sub_accounts: z
    .object({
      data: z
        .array(
          z
            .object({
              id: z.string().describe("The sub-account's ID (pass as sub_account_id to other tools)."),
              name: z.string().describe("The sub-account's name."),
              parentAccountId: z.string().describe("ID of the account this sub-account belongs to."),
              createdAt: z.string().describe("When the sub-account was created (ISO 8601)."),
            })
            .passthrough()
        )
        .describe("Sub-accounts on this page."),
      ...listMeta,
    })
    .passthrough()
    .describe("A page of sub-accounts."),

  list_agents: z
    .object({ data: z.array(agentObject).describe("Agents on this page."), ...listMeta })
    .passthrough()
    .describe("A page of agents."),

  create_agent: agentObject.describe("The newly created agent."),

  update_agent: agentObject.describe("The updated agent."),

  delete_agent: z
    .object({
      success: z.boolean().describe("Whether the delete succeeded."),
      id: z.string().describe("ID of the deleted agent."),
      name: z.string().describe("Name of the deleted agent."),
    })
    .passthrough()
    .describe("Confirmation of the deleted agent."),

  get_agent: agentObject.describe("The requested agent and its full configuration."),

  attach_number: z
    .object({
      agentId: z.string().describe("ID of the agent the number was attached to."),
      number: agentNumber.describe("The attached phone number."),
    })
    .passthrough()
    .describe("The attachment result: the number and the agent it now belongs to."),

  detach_number: z
    .object({ success: z.boolean().describe("Whether the detach succeeded.") })
    .passthrough()
    .describe("Confirmation that the number was detached."),

  list_voices: z
    .object({ data: z.array(voiceEntry).describe("Available voices.") })
    .passthrough()
    .describe("Voices available for agents."),

  list_conversations: z
    .object({
      data: z.array(z.object(conversationFields).passthrough().describe("An SMS conversation thread.")).describe("Conversations on this page."),
      ...listMeta,
    })
    .passthrough()
    .describe("A page of SMS conversations."),

  get_conversation: z
    .object({
      ...conversationFields,
      messages: z.array(messageEntry).optional().describe("The conversation's messages, up to message_limit."),
    })
    .passthrough()
    .describe("One SMS conversation with its message history."),

  get_conversation_messages: z
    .object({
      data: z.array(messageEntry).describe("Messages in the conversation, newest first."),
      ...listMeta,
      nextCursor,
    })
    .passthrough()
    .describe("A page of a conversation's message history."),

  update_conversation: z.object(conversationFields).passthrough().describe("The conversation after its metadata was updated."),

  list_contacts: z
    .object({
      data: z.array(z.object(contactFields).passthrough().describe("A saved contact.")).describe("Contacts on this page."),
      ...listMeta,
    })
    .passthrough()
    .describe("A page of saved contacts."),

  manage_contact: z
    .object({
      ...contactFields,
      success: z.boolean().optional().describe("Present on delete: whether it succeeded."),
      confirmationRequired: z.boolean().optional().describe("True when a delete only previewed (confirm was not true); re-call with confirm=true to delete."),
    })
    .passthrough()
    .describe("The saved contact (create/update), a success flag (delete), or a confirmation-required preview."),

  get_usage: z
    .object({
      numbers: usageNumbers.optional().describe("Phone-number usage (summary mode)."),
      stats: z.record(z.string(), z.number()).optional().describe("Message/call/webhook totals (summary mode)."),
      periodStart: z.string().optional().describe("Start of the summary period (ISO 8601)."),
      periodEnd: z.string().optional().describe("End of the summary period (ISO 8601)."),
      breakdown: z.string().optional().describe("Which breakdown was returned."),
      data: z
        .array(
          z
            .object({
              date: z.string().optional().describe("Day of the bucket (daily mode)."),
              month: z.string().optional().describe("Month of the bucket (monthly mode)."),
              messages: z.number().optional().describe("Messages in the bucket."),
              calls: z.number().optional().describe("Calls in the bucket."),
              webhooks: z.number().optional().describe("Webhook deliveries in the bucket."),
            })
            .passthrough()
            .describe("One time-series bucket.")
        )
        .optional()
        .describe("Per-day or per-month series (time-series modes)."),
      days: z.number().optional().describe("Days covered (daily mode)."),
      months: z.number().optional().describe("Months covered (monthly mode)."),
    })
    .passthrough()
    .describe("Account usage: a summary, or a daily/monthly time series."),

  get_webhook: z
    .object({
      ...webhookFields,
      configured: z.boolean().optional().describe("False when no webhook is configured."),
    })
    .passthrough()
    .describe("The webhook configuration (signing secret always masked; retrieve it from the dashboard)."),

  set_webhook: z.object(webhookFields).passthrough().describe("The saved webhook (signing secret always masked; retrieve it from the dashboard)."),

  delete_webhook: z
    .object({ success: z.boolean().describe("Whether the delete succeeded.") })
    .passthrough()
    .describe("Confirmation that the webhook was removed."),

  test_webhook: z
    .object({
      success: z.boolean().describe("Whether your endpoint accepted the test event."),
      httpStatus: z.number().nullable().describe("HTTP status your endpoint returned, or null."),
      errorMessage: z.string().nullable().describe("Error message if the test failed, or null."),
    })
    .passthrough()
    .describe("The result of sending a test event to the webhook."),

  list_webhook_deliveries: z
    .object({ data: z.array(deliveryEntry).describe("Recent delivery attempts."), ...listMeta })
    .passthrough()
    .describe("A page of webhook delivery history."),

  list_whatsapp_templates: z
    .object({
      connected: z.boolean().describe("Whether a WhatsApp Business connection is active."),
      connectionIds: z.array(z.string()).describe("WhatsApp Business connection IDs queried."),
      data: z
        .array(
          z
            .object({
              connectionId: z.string().describe("WhatsApp Business connection ID owning this template."),
              id: z.string().nullable().describe("Template ID (or HSM ID) when returned by the API, or null."),
              name: z.string().describe("Template name to pass as template.name in send_message."),
              language: z.string().nullable().describe("Template language code (e.g. en_US) to pass as template.language, or null."),
              status: z.string().nullable().describe("Approval status (only APPROVED templates can be sent), or null."),
              category: z.string().nullable().describe("Template category: MARKETING, UTILITY, or AUTHENTICATION, or null."),
              parameterFormat: z.string().nullable().describe("Meta parameter_format: POSITIONAL or NAMED when reported or inferred, or null."),
              variablesShape: z
                .enum(["array", "object", "none"])
                .describe("Shape expected for send_message template.variables (body): 'array' for {{1}}, 'object' for {{name}}, or 'none'."),
              variables: z.array(z.string()).describe("Body placeholder tokens in expected order (e.g. ['1', '2'] or ['first_name'])."),
              headerVariablesShape: z
                .enum(["array", "object", "none"])
                .describe("Shape expected for send_message template.header_variables: 'array', 'object', or 'none'."),
              headerVariables: z.array(z.string()).describe("Header placeholder tokens when the header contains variables."),
              buttonVariables: z.array(z.string()).describe("Dynamic URL placeholder tokens extracted from BUTTONS components (e.g. ['1'])."),
              rejectedReason: z.string().nullable().describe("Meta rejection reason when status is REJECTED, or null."),
            })
            .passthrough()
            .describe("A WhatsApp template and its send_message variable shape.")
        )
        .describe("Discovered WhatsApp templates."),
      total: z.number().int().describe("Total templates returned."),
    })
    .passthrough()
    .describe("WhatsApp Business templates with approval status and variable shape for send_message."),
};
