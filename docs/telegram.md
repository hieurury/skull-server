# Telegram private-chat MVP

Bot: https://t.me/hieurury_skull_bot

This adapter uses long polling and the existing Gemini agents. Google OAuth,
Drive, Calendar and Docs are not required. Only private text messages are handled;
groups, files, audio and forwarded sender identities are not used for account access.

## Run locally

1. Copy `.env.example` to `.env` if you do not already have one. Preserve existing
   values. Configure MongoDB, JWT_SECRET, and GOOGLE_API_KEY for Gemini.
2. Put the token issued by the official @BotFather in TELEGRAM_BOT_TOKEN. Never
   commit it, paste it into source, or send it in a chat/screenshots.
3. Set TELEGRAM_BOT_USERNAME=hieurury_skull_bot and TELEGRAM_ENABLED=true.
4. Run `pnpm install --frozen-lockfile` and `pnpm run start:dev` (or build and run
   production). The process must remain awake for the bot to reply. Run exactly
   one polling instance; disable Telegram on other replicas. An existing webhook
   is not deleted automatically: remove it intentionally before using polling.
5. Open the bot and send `/id`. This and `/help` work before account linking.
6. For the first owner, set TELEGRAM_OWNER_ID to that numeric ID and
   TELEGRAM_OWNER_USERNAME to your **existing Skull account username**, then
   restart the backend. Send an ordinary message to link and chat. This is an
   explicit server-configured mapping, not Telegram username matching. Never map
   another person's Telegram ID to a privileged local account.
7. Pick GEMINI_MODEL and optionally GEMINI_ROUTER_MODEL from the model IDs actually
   available to your AI Studio project. Empty values retain the existing agent
   defaults; those defaults are not guaranteed to be available to your project.

No public domain, inbound port or webhook is needed for local long polling.
Outbound access to api.telegram.org, Gemini and MongoDB is required. Polling
startup verifies the bot ID/username and rejects an active webhook. Disabled
Telegram does not require a token and does not affect existing HTTP chat APIs.

## Linking other existing accounts

Authenticate to the backend using the existing /auth/login endpoint. With that
bearer JWT, POST `/integrations/telegram/link-code` with:

```json
{ "telegramUserId": "THE_ID_RETURNED_BY_THE_BOT" }
```

The response contains `/link <code>`. Send that command privately to this bot
using the specified Telegram account within ten minutes. The code is hashed at
rest, one-use and bound to bot, Telegram numeric ID and the authenticated local
account. Never send a password or JWT to the Telegram bot. There is no new account
registration or automatic public-user provisioning in this MVP.

One local account maps to one Telegram account per bot. Existing links cannot be
overwritten to point at another local account. Switching identities is not part
of the initial setup; disconnect and have the operator review the mapping rather
than changing ownership silently.

## Commands

| Command | Behavior |
| --- | --- |
| /start, /help | Show help without a Gemini call |
| /id | Show the actual sender's numeric Telegram ID |
| /link CODE | Consume an authenticated, short-lived link code |
| /new | Clear saved Telegram context |
| /unlink | Disable the mapping and clear saved context; bootstrap does not silently relink it |
| ordinary text | Recheck the active local account, reserve quota and call existing agents |

After /unlink, a fresh authorized /link code is required to reactivate the same
mapping. History reset does not delete Telegram's own message copies or undo
previously executed tools.

## Execution and limits

- The existing trusted principal and tool permission checks are reused. A local
  account frozen or deleted after linking cannot call agents.
- Level 0–2 accounts must have request/token quota. One request is reserved
  atomically before a model call; completed model usage is deducted. Level 3
  follows the existing unlimited policy.
- Up to six previous user/assistant turns are stored in MongoDB per link and
  passed to routing and specialist agents. Prompts are limited to 6000 characters;
  responses are bounded to approximately 12000 characters and sent as plain text
  in Unicode-safe chunks within Telegram message limits. Markdown is not parsed.
- One polling worker processes updates serially. The cursor persists in MongoDB;
  unique receipts suppress redelivered update IDs for seven days. A conflicting
  poller (409) or revoked token (401/403) stops polling and emits a sanitized log.
- Receipts are recorded before execution: processing is **at most once**, not a
  transactional exactly-once guarantee. A crash after claiming an update may
  leave it unanswered. Delivery failures are not retried automatically to avoid
  replaying tool writes. Check results before sending a mutating request again.
- Each model run has a 180-second cooperative deadline. Shutdown aborts polling
  and the current run. Operations already committed cannot be rolled back.
- API failures do not echo token-bearing URLs or raw provider errors to chat.
  Receipt/expiry and unique-link indexes must exist before enabling the bot.

The shared bot username alone does not authorize access to a Telegram account or
provide a Bot Token. Live verification requires the operator's environment and
credentials. This change does not claim the bot is already running.

## Verification

Run `pnpm exec jest --runInBand`, `pnpm exec tsc --noEmit`, and `pnpm run build`.
Tests mock Telegram/Gemini/MongoDB boundaries and exercise linking, command
routing, history, quota, deduplication, private-chat restrictions, Unicode chunks,
error sanitization, cursor progression and shutdown. No live messages are sent.

Official API reference: https://core.telegram.org/bots/api
