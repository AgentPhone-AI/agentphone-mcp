# AgentPhone MCP Server

Give AI agents real phone numbers, SMS, and voice calls via the [Model Context Protocol](https://modelcontextprotocol.io).

**AgentPhone** lets your AI agent buy phone numbers, send/receive SMS, and place voice calls — all through natural language in Cursor, Claude Desktop, or any MCP-compatible client.

**Agents** are the core concept — each agent gets its own phone numbers, voice personality, system prompt, and webhook. Think of an agent as a virtual team member with its own phone line. You can create agents for different purposes (support, sales, scheduling) and configure how they sound and behave on calls.

## Quick Start

### 1. Get your API key

Sign up at [agentphone.ai](https://agentphone.ai) and create an API key from **Settings**.

### 2. Connect via MCP

**Option A: Remote server (recommended)**

Point your MCP client at the hosted endpoint — no install needed:

```json
{
  "mcpServers": {
    "agentphone": {
      "type": "streamable-http",
      "url": "https://mcp.agentphone.ai/mcp",
      "headers": {
        "Authorization": "Bearer your_api_key_here"
      }
    }
  }
}
```

Works with any MCP client that supports Streamable HTTP transport (Switchboard, remote agent platforms, etc.).

**Option B: Local server (stdio)**

Runs locally via `npx` — works with Cursor, Claude Desktop, Windsurf, and Claude Code:

**Cursor:** Settings > MCP or `~/.cursor/mcp.json`
**Claude Desktop:** `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows)

```json
{
  "mcpServers": {
    "agentphone": {
      "command": "npx",
      "args": ["-y", "agentphone-mcp"],
      "env": {
        "AGENTPHONE_API_KEY": "your_api_key_here"
      }
    }
  }
}
```

**Option C: Self-hosted HTTP server**

Run your own HTTP MCP endpoint:

```bash
PORT=3000 npx agentphone-mcp --http
```

Then connect to `http://localhost:3000/mcp` and configure your MCP client to send
`Authorization: Bearer <your AgentPhone API key>` with each request. A server-side
`AGENTPHONE_API_KEY` alone does **not** authorize HTTP callers.

**Warning:** `AGENTPHONE_ALLOW_ANONYMOUS=true` opts into using the server's
`AGENTPHONE_API_KEY` for requests with no `Authorization` header, only when OAuth
is off. Anyone who can reach that endpoint can act as the account: only enable
this behind your own authentication. Malformed headers are rejected, and a
caller's supplied bearer is never replaced by the server key.

## What Can It Do?

Once configured, just ask your AI agent things like:

- *"Buy me a phone number in the 415 area code"*
- *"Create a support agent that greets callers and helps with billing"*
- *"Call +14155551234 and have a conversation about scheduling a dentist appointment"*
- *"Text +14155551234 saying 'Your appointment is confirmed for 3pm tomorrow'"*
- *"Show me my recent calls and transcripts"*
- *"List the available voices and switch my agent to a different one"*
- *"Set up a webhook so I get notified when someone calls or texts my number"*
- *"Show me this month's usage breakdown"*

## Transport & hosting

The server ships two transports from one entry point (`node dist/index.js`):

- **stdio** (default): bare `npm start` / `npx agentphone-mcp` runs the standard
  MCP stdio transport for local clients, using `AGENTPHONE_API_KEY`.
- **HTTP**: set `PORT` or pass `--http` (pass `--stdio` to force stdio even when
  `PORT` is set) to run the Streamable HTTP server, reachable at `/mcp`. Use
  `--port <n>` or `--port=<n>` to set its port; `--port` alone does not switch
  transports. The HTTP layer is built on the
  [mcp-use](https://docs.mcp-use.com) framework, which owns Streamable HTTP, the
  SSE stream, session management, and the OAuth discovery endpoints.

- **Hosted:** `https://mcp.agentphone.ai/mcp`
- **Self-hosted HTTP:** `PORT=3000 npm start` → `http://localhost:3000/mcp`

### Authentication

1. **OAuth (recommended for end users):** the framework proxies an
   Authorization Code + PKCE flow to the AgentPhone authorization server, so the
   client opens a browser to sign in at agentphone.ai — no key to paste. Enable
   it by setting `MCP_OAUTH_CLIENT_ID` (a client pre-registered with the
   AgentPhone AS). `MCP_OAUTH_CLIENT_SECRET` is optional: set it to run the
   gateway as a confidential client, or leave it unset to run as a **public
   client** (the gateway must then be registered with
   `token_endpoint_auth_method=none`). Public mode advertises `none` to
   downstream clients, which strict OAuth clients require.
2. **Bearer token (OAuth off):** each HTTP request sends
   `Authorization: Bearer <your API key>`. The server-side `AGENTPHONE_API_KEY`
   is only used for requests without an authorization header when
   `AGENTPHONE_ALLOW_ANONYMOUS=true`. That opt-in is ignored when OAuth is
   enabled, and anyone who can reach an anonymously enabled endpoint can act as
   the account. Put it behind your own authentication.

With OAuth enabled, bearer tokens are verified through the backend’s `/auth/me`;
the anonymous opt-in does not bypass that verification.

The caller’s credential is forwarded to the AgentPhone REST API for validation.
The optional anonymous mode instead uses the configured server API key.

## Environment Variables

Runtime settings:

| Variable | Required | Applies to | Purpose |
|----------|----------|------------|---------|
| `AGENTPHONE_API_KEY` | Yes for stdio; needed for HTTP anonymous mode | stdio and HTTP | AgentPhone API key for stdio. HTTP uses it only for requests that omit the authorization header when `AGENTPHONE_ALLOW_ANONYMOUS=true` and OAuth is off. |
| `PORT` | No | HTTP selection and port | Setting it selects HTTP mode (unless `--stdio` is passed) and sets the port (default `3000`; overridden by `--port`). |
| `AGENTPHONE_BASE_URL` | No | stdio and HTTP | AgentPhone API base URL (default `https://api.agentphone.ai`); also the default OAuth issuer. |
| `AGENTPHONE_ALLOW_ANONYMOUS` | No, defaults to off | HTTP without OAuth | Set to `true` to use `AGENTPHONE_API_KEY` when a request omits the authorization header. Ignored when OAuth is enabled. Anyone who can reach the endpoint can act as the account. |
| `MCP_OAUTH_CLIENT_ID` | No; required to enable OAuth | HTTP OAuth | Client ID registered with the AgentPhone authorization server. |
| `MCP_OAUTH_CLIENT_SECRET` | No | HTTP OAuth | Set for a confidential gateway client; leave unset for a public client registered with `token_endpoint_auth_method=none`. Has no effect without a client ID. |
| `AGENTPHONE_OAUTH_AUTHORIZE` | No | HTTP OAuth | Authorization URL (default `https://agentphone.ai/oauth/authorize`). |
| `AGENTPHONE_OAUTH_ISSUER` | No | HTTP OAuth | OAuth issuer URL (defaults to `AGENTPHONE_BASE_URL`). |
| `AGENTPHONE_MCP_PUBLIC_URL` | No | HTTP install manifest | Public base URL advertised in `/.well-known/mcp.json`. If unset, it is derived from the request. |
| `MCP_ENABLE_INSPECTOR` | No | HTTP | Set to `true` to force development mode and expose mcp-use's unauthenticated Inspector UI at `/inspector` (use only in non-production environments). Set to `false` to force production mode. |
| `NODE_ENV` | No | HTTP | Controls mcp-use mode when `MCP_ENABLE_INSPECTOR` is unset: `development` enables development mode and exposes the unauthenticated Inspector at `/inspector`, so keep it unset or `production` in production. Defaults to production when neither sets a mode. An explicit `true` or `false` on `MCP_ENABLE_INSPECTOR` takes precedence. |
| `WAKESHIFT_KEY` | No | HTTP with `AGENTPHONE_EVENTS_SECRET` | Wakeshift app key. With the events secret, enables `watch_messages` and message wake notifications. |
| `AGENTPHONE_EVENTS_SECRET` | No | HTTP with `WAKESHIFT_KEY` | Standard Webhooks secret shared with AgentPhone. With the Wakeshift key, enables `POST /internal/events/message-received`. See [docs/backend-events.md](docs/backend-events.md). |

Development and operations scripts:

| Variable | Required | Applies to | Purpose |
|----------|----------|------------|---------|
| `OPENAPI_URL` | No | `npm run check:contract` | OpenAPI spec URL (default `https://api.agentphone.ai/openapi.json`). |
| `MCP_CANARY_URL` | No | `npm run canary` | Deployed `/mcp` URL; unset skips the canary. |
| `MCP_CANARY_TOKEN` | No | `npm run canary` | Optional bearer token for the canary connection; when set, also runs one read-only tool call (`list_voices`). |
| `MCP_CANARY_TIMEOUT_MS` | No | `npm run canary` | Overall canary deadline in milliseconds (default `20000`). |

## Support matrix

| Dimension | Supported |
|-----------|-----------|
| Transports | stdio (default) and Streamable HTTP (set `PORT` / `--http`) |
| Tested runtime | Node `^20.19.0 \|\| >=22.12.0` (CI runs 20, 22, 24) |
| Clients | Any MCP client — verified with Cursor, Claude Desktop, Claude Code, Windsurf (stdio); Streamable-HTTP clients and remote agent platforms (HTTP) |
| Auth modes | stdio: `AGENTPHONE_API_KEY`. HTTP: per-request bearer, OAuth (Authorization Code + PKCE), or anonymous server-key fallback (`AGENTPHONE_ALLOW_ANONYMOUS=true`, OAuth off) |
| Channels | SMS and iMessage (send/receive); voice calls (webhook-driven or built-in AI) |
| Number types | US and Canada numbers |

## Highlights

- **Phone numbers** — buy and manage numbers in any US/CA area code
- **SMS** — send and receive text messages, view conversation threads
- **Voice calls** — place outbound calls with built-in AI conversation (no webhook needed) or bring your own webhook
- **Inbound handling** — set up webhooks to receive and respond to inbound calls and texts in real time
- **Agents** — create agents with custom voices, system prompts, call transfer, and voicemail
- **Usage & billing** — monitor number usage, message/call/webhook volume, and daily/monthly breakdowns

## Authorization & safety

- **Every outbound call and message is individually authorized by the user.** `make_call`, `make_conversation_call`, and `send_message` do nothing unless `confirm=true` is passed — without it they return a preview of the **full** destination(s) and content (all group recipients, the complete message body, every media URL, and any interactive payload) for the user to approve first (the same two-step pattern `buy_number` uses). There is no bulk-send path that skips a person in the loop.
- **Greetings and prompts are sent as provided.** The connector passes your greeting, topic, system prompt, opening line, and voicemail to the API as you write them, without adding wording of its own. You are responsible for any AI self-identification your use case or jurisdiction requires — put it in the greeting or the agent's instructions (e.g. a greeting that opens with "Hi, I'm Jordan's AI assistant calling to confirm your appointment").
- **No audio is exposed.** Voice synthesis happens only inside live calls; no tool returns audio files or call recordings. (`list_voices` includes a static voice-sample `preview_audio_url`, which is a library clip, not call audio.)

## All Tools (35)

### Account

| Tool | Description |
|------|-------------|
| `account_overview` | Get a full snapshot of your account — agents, numbers, webhook, and usage |
| `get_usage` | Get usage stats — number usage, billed SMS segments, and message/call/webhook volume. Use `breakdown` for daily or monthly time-series. |
| `list_sub_accounts` | List your sub-accounts. Pass a sub-account's ID as `sub_account_id` to any other tool to act on it. Also returns `currentAccount`, the account you're connected to. |

#### Sub-accounts

Every tool except `list_sub_accounts` accepts an optional `sub_account_id`. With it, the tool acts on that sub-account (its agents, numbers, messages, and calls) instead of the account you signed in with. This works with OAuth and with API keys: the server sends the ID as the `X-Sub-Account-Id` header, and the API only allows it when your account is the sub-account's parent.

If you connected a sub-account itself, the connection is scoped to it: `list_sub_accounts` returns only that sub-account, and you can omit `sub_account_id`. To reach the main account or its other sub-accounts, reconnect and choose the main account on the authorization screen (OAuth), or use the main account's API key. (A backend that doesn't return `currentAccount` yet lists every sub-account instead, but the connection can still act only on its own.)

### Phone Numbers

| Tool | Description |
|------|-------------|
| `list_numbers` | List all phone numbers in your account |
| `buy_number` | Purchase a new phone number with optional `area_code` and `agent_id` |

### SMS

| Tool | Description |
|------|-------------|
| `send_message` | Send SMS, iMessage, or WhatsApp. **Requires `confirm=true`** (previews first — every message is individually authorized by the user). Supports media, threaded replies (`reply_to_message_id`), iMessage effects (`send_style`), existing groups (`to_number`) or new groups (`recipients`), and WhatsApp interactive content (`channel=whatsapp` with `buttons`/`list`/`cta`/`template`) |
| `check_capabilities` | Check which channels a phone number can receive (iMessage / SMS / RCS) before sending |
| `check_readiness` | Check a number is ready before sending/calling: active + assigned + channel-capable are hard blockers. For an explicit US SMS check, missing A2P/10DLC registration on the number or unfinished carrier setup also blocks; otherwise those, account registration status and recipient reachability are warnings. Texting a Canadian number needs neither registration nor carrier setup, so those never block it. Returns `ready`, blockers, warnings, and next steps (credit/concurrency are enforced at send time, not pre-checkable) |
| `get_messages` | Get messages for a specific number. Page older history with `cursor` (from `nextCursor`); `before`/`after` are optional time filters. |
| `list_conversations` | List SMS conversations. Pass `agent_id` to filter by agent. |
| `get_conversation` | Get a conversation with a bounded tail of recent messages |
| `get_conversation_messages` | Page through a conversation's full message history with `cursor` |
| `update_conversation` | Set metadata on a conversation |

### Contacts

| Tool | Description |
|------|-------------|
| `list_contacts` | List saved contacts (address book). Filter with a `search` term. |
| `manage_contact` | Create, update, or delete a contact (set `action`). Delete **requires `confirm=true`** (previews first; cannot be undone) |

### Voice Calls

| Tool | Description |
|------|-------------|
| `list_calls` | List calls. Scope by `agent_id` **or** `number_id`, or filter the account-wide list by status/direction/search. Scope and filters can't be combined. |
| `get_call` | Get call details and transcript, including end reason, failure reason when available, and whether a recording is available (the recording audio/link is never exposed) |
| `end_call` | End an in-progress call (safe to retry; ending a finished call is a no-op) |
| `make_call` | Place an outbound call (webhook-driven). **Requires `confirm=true`** (previews first — every call is individually authorized by the user). Supports recording, variables, model tier, call-screening controls, and `wait_for_speaker` (connect silently and let the person speak first) |
| `make_conversation_call` | Place a call with built-in AI conversation — no webhook needed. **Requires `confirm=true`** (previews first — every call is individually authorized by the user). Supports recording, variables, model tier, call-screening controls, and `wait_for_speaker` |

### Agents

| Tool | Description |
|------|-------------|
| `list_agents` | List all agents with their numbers and voice config |
| `create_agent` | Create an agent with voice, system prompt, call transfer, voicemail, call-screening identity/purpose, and voice tuning (speed, interruption sensitivity, backchannel, language, and more) |
| `update_agent` | Update an agent's configuration (incl. call-screening identity/purpose) |
| `delete_agent` | Delete an agent (numbers are kept but unassigned) |
| `get_agent` | Get agent details including phone numbers and voice config |
| `attach_number` | Assign a phone number to an agent |
| `detach_number` | Remove a phone number from an agent |
| `list_voices` | List available voices for agents |

### Webhooks

`get_webhook`, `set_webhook`, `delete_webhook`, and `list_webhook_deliveries` accept an optional `agent_id` — pass it to manage an agent-specific webhook, omit it for the project-level default. Agent webhooks take priority over project-level. `test_webhook` is different: its `agent_id` only selects which agent's test payload to send (required when the account has 2+ agents), and it always tests the project-level webhook.

| Tool | Description |
|------|-------------|
| `get_webhook` | Get webhook configuration |
| `set_webhook` | Set a webhook URL for inbound messages and call events |
| `update_webhook` | Change which events are delivered (or context limit / timeout) without rotating the secret |
| `delete_webhook` | Remove a webhook |
| `test_webhook` | Send a test event to verify your webhook works. Pass `agent_id` to choose the payload agent (required for 2+ agents) |
| `list_webhook_event_types` | List the event types you can subscribe to (names + defaults) |
| `list_webhook_deliveries` | View delivery history for debugging |

`get_webhook` and `set_webhook` never return the signing secret, for either scope —
it is always masked, so it can't land in model context, transcripts, or client logs.
Retrieve the secret from the AgentPhone dashboard to verify webhook signatures.

## Development

```bash
git clone https://github.com/AgentPhone-AI/agentphone-mcp.git
cd agentphone-mcp
npm install
npm run dev     # Run with tsx (hot reload)
npm run build   # Compile TypeScript
npm start       # Run compiled JS — stdio by default; set PORT (or pass --http) for the HTTP server
npm test        # Build + run the full test suite (both transports, output-schema contracts)
```

### Release & deployment checks

| Command | What it verifies |
|---------|------------------|
| `npm run check:release` | Version is identical across `package.json`, `server.json`, and the built handshake (run in `prepublishOnly`). |
| `npm run smoke:pack` | Runs `npm pack`, installs the resulting tarball in a clean dir, and runs the 204 detach regression against that **packed tarball** (the same bytes `npm publish` would upload; run in `prepublishOnly`). |
| `npm run check:contract` | Fetches the live OpenAPI and asserts the endpoints/fields the tools depend on still exist (message cursors + item fields, call filters, outbound-call request/response fields the client uses, the detach endpoint, and the `from_` sender field). Network-dependent, so it's not part of `npm test` — run before a release or as a non-blocking CI job. Override with `OPENAPI_URL`. |
| `npm run canary` | Read-only post-deploy canary: connects to `MCP_CANARY_URL`, checks the handshake and tool surface, and (with `MCP_CANARY_TOKEN`) runs one read-only tool. No mutations; skips cleanly when `MCP_CANARY_URL` is unset. |

## How It Works

This MCP server connects your AI assistant to the [AgentPhone API](https://agentphone.ai). Your assistant talks to the MCP server, which calls the AgentPhone API, which talks to the phone network.

```
Your AI Assistant  <-->  agentphone-mcp  <-->  AgentPhone API  <-->  Phone Network
```

**Outbound**: your assistant places calls and sends texts through AgentPhone's API.

**Inbound**: when someone calls or texts your number, AgentPhone sends a webhook event to your server — you can then respond programmatically or let your agent's built-in AI handle it.

## License

MIT
