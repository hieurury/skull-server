# Telegram private-chat MVP

For the optional multi-bot group adapter and rollout steps, see [telegram-groups.md](telegram-groups.md). The restrictions below describe the private-chat adapter.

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

### Login and consent handoff

In a private chat with the main Skull bot, `/connect` returns the HTTPS login page with the actual sender's numeric Telegram ID. After Skull login, the user explicitly creates a ten-minute code and returns through a Telegram `start=link_<code>` link (or sends `/link <code>`). The code is hashed server-side, bound to the Skull account and exact Telegram sender, and atomically consumed. A URL query parameter alone never creates a link. Each character reuses this main-bot identity mapping.

`/google` in the main bot's private chat shows only the authenticated owner's Skull username, linked Google email and available capabilities. It does not invoke AI or read mailbox/calendar contents. Users should confirm this mapping before Google work is enabled. Google agent tools and scheduled reminders are not yet connected to Telegram.

### Private bot identity

The main bot's private conversation runs Skull directly rather than passing through the multi-agent administrator. Other characters cannot speak through Skull's identity. Requests to find a named colleague (for example, `handy đâu nhỉ?`) and explicit scheduling requests return the configured colleague's Telegram URL before AI/quota reservation. URLs come from bot username configuration, never model-generated values. Unconfigured colleagues receive an unavailable response. This does not add Google execution tools. Character bots now have their own private chat handlers as described below.


### Character private chats

The fleet dispatches both groups and private updates through TelegramChatService with the actual bot API and fixed character. Skull, Spirit, Handy and Keeper reply through their own Telegram identity; the administrator is bypassed in every private chat. All bots reuse the main Skull account link, recheck active accounts and quota, and deduplicate receipts per bot. Private histories for extra characters use TelegramConversation scoped by bot/chat/sender and bound to the current Skull account. History from a different account is not loaded after relinking. `/new` resets only the current character; `/unlink` disables the shared link and clears conversation histories. Google execution is still not exposed in these chats.


Current per-bot Google tool wiring, permissions and commands: see [bot-roles-and-commands.md](bot-roles-and-commands.md). Google tools are now available in private Telegram chats only; earlier notes about all Telegram Google tools being unavailable are superseded by that document. Proactive notifications and group Google execution remain unfinished.

### Message presentation

All bot sends now render a conservative Markdown subset to Telegram HTML: bold, simple italic, strikethrough, inline/fenced code, heading-as-bold, bullets and HTTP(S) links. Raw HTML is escaped, not trusted. Formatting spans are closed/reopened across chunks with at most 3500 UTF-16 units of visible text; surrogate pairs are preserved. Large link previews are disabled. On a Telegram HTTP 400 rejection, send falls back once to the readable plain representation; network/429 errors are never retried automatically. Exact Google confirmation previews use explicit plain mode to preserve their content.

Private and group prompts share concise Telegram presentation instructions. Google confirmation receipts display a status, relevant title/times and validated Google links, instead of raw provider JSON/IDs. Previous messages are not edited retroactively. Reference: https://core.telegram.org/bots/api#formatting-options

### Social chat versus structured output (all four characters)

A shared presentation layer in `src/telegram/agent-presentation.ts` separates social chat (no forced heading) from capability cards, lists, information/summary cards, task results and system/error states. The same rules apply to private and group replies. Natural capability questions such as “bạn có thể làm gì?” use the server's known bot role and actual feature boundaries, without a model call. Google lists/details use trusted tool-result data; interpretation requests (summary/analysis/comparison) remain with the model and receive an information layout. Unknown tool data shapes are never dumped into chat. Successful write receipts and previews retain their own templates and do not receive a second header. This format distinction does not change bot tools or data-access permissions.

### Real pixel-art image cards

Compact structured replies (known bot header, at most 850 source characters, no confirmation code) are rendered locally to PNG with per-character pixel sprites and palettes, stepped frames and data-driven text. Rendering uses @resvg/resvg-wasm and bundled DejaVu fonts (license in assets/fonts), so there is no native canvas dependency, AI image request or additional model tokens. Keep the assets/fonts directory with the deployment. The WASM approach is portable but not yet verified on the A51.

The bot uploads the PNG via sendPhoto with the original accessible formatted caption and, when applicable, a validated Google URL button. Chat/social messages, long responses and exact confirmation previews stay text. No private cards are written to disk or sent to an image-generation provider by the runtime. Renderer/photo validation errors fall back to text; uncertain network errors do not resend, preventing duplicates. Set TELEGRAM_PIXEL_IMAGES=false to disable photos. Artwork is generated by pixel-card-renderer.ts; message data still comes from the existing tool/result/presentation layers.

### ID card portrait and non-duplicated output

Handy image cards now embed the selected `assets/telegram/handy/handy-avatar-cool.png` in the portrait slot. Complete short cards are sent without a duplicate caption; their Google/Telegram URLs become inline buttons. Before sending only an image, the sender checks that the title and every body line fit, and all removed links can be preserved as buttons. Longer/unhandled-link messages fall back to text rather than silently truncating content. Plain previews and confirmation codes remain text. Earlier statements that every photo always carries the full text caption are superseded by this behavior.
