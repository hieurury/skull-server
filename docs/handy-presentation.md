# Handy presentation contract

Handy identity and tool-result views are separate. Avatar/biography/large decorative member header are only used for explicit self-information requests such as “bạn là ai”, “bạn có thể làm gì”. Ordinary social conversation remains text.

| Data / request | View |
| --- | --- |
| Self introduction and capabilities | Handy ID card, selected cool-expression avatar, member branding |
| Calendar events on one Vietnam-local day | Chronological timeline; time and subject |
| Calendar events over multiple days | Date / time / event table |
| Requested event-count statistics | Bar chart grouped by local date, based on actual returned events |
| No returned events | Compact empty-state panel with the queried date/time range |
| Event creation/update/deletion | Compact operation receipt with event title and available start/end, no portrait |
| Event details | Compact detail panel and Google/Meet action buttons |
| Internal tasks | Status / priority / task table, explicitly labeled Skull internal data |
| Internal plans | Status / progress / plan table, progress only from actual stored stats |
| Errors, unlinked accounts, unavailable features | Functional status panel, never identity card |

Calendar range is returned by the service with the Google response, so the display does not imply the whole day is free when only a partial/future range was queried. Calendar lists currently return at most 30 events and disclose additional pages rather than inventing complete aggregates. Bar charts show event counts, not fabricated workload or productivity scores. Charts are not selected just for decoration; they require a statistics/chart request and data. Empty results use an empty state rather than a zero-data chart. Large results continue to fall back to formatted text under the existing no-truncation rule.

Functional SVG layouts are in `src/telegram/handy-result-renderer.ts`; data-to-view mapping is in `src/telegram/handy-results.ts`. Avatar is loaded only for the identity view. Intermediate data lookups are suppressed when the same turn produces an operation receipt or confirmation preview. Important-action confirmation content remains text for copying the one-time code. Cards retain action buttons and omit duplicate captions. These rules change presentation only, not Google permissions, quotas or notification scheduling.

The other agents' individual result-layout redesign is separate future work; this iteration deliberately completes Handy's identity/result distinction first.

## Handy conversation and expression

Handy now separates conversational expression from factual tool output. The shared, Zod-validated `handyExpressionSchema` lets the existing `express_emotion` tool suggest mood, layout, delivery and one of six approved stickers. It does not grant capabilities or perform actions. Unknown values are ignored; substantive content, errors and previews cannot become sticker-only responses. The receiving bot resolves its own `file_id` through `getStickerSet`, caches the mapping for one hour and sends via `sendSticker` (https://core.telegram.org/bots/api#sendsticker); `file_unique_id` is only used to identify the intended published asset.

Private and addressed group conversations use the same Handy tone and expression rules. Group conversations still have no Google tools. A three-minute persisted per-conversation cooldown prevents decorative sticker repetition; an explicit user sticker request can bypass that cooldown. At most one sticker is attempted per turn. Missing assets or send failures retain/fall back to the complete text. There are no matching sad/angry/tired assets yet, so those moods use words, not an unrelated cheerful sticker. `/new` clears conversational state. Mood is stylistic state, not a claim of human sentience or a reason to refuse work.

Social replies remain plain. Explanations, step lists and comparisons reuse compact functional views where they fit; long/copyable content uses Telegram formatted text. Actual Calendar/task results retain their existing data-driven views and override narrative/sticker suggestions. Conditional capabilities questions do not trigger the ID card. Clear cross-specialist actions keep deterministic handoff; broader Handy questions are interpreted by the model rather than redirected merely because they mention email or files.

`answer_start` events discard intermediate model drafts before a tool continuation, preventing duplicate final prose. A completed tool receipt/preview survives a later model-provider failure; this does not retry any operation. Calendar read failures also get factual server-generated error receipts.

### Evaluation (2026-11-06)

Run `node scripts/eval-handy-conversation.cjs` after build, with existing local model configuration. It uses production AppService prompts/streaming but fixture tools only: no DB access, no Google changes and no Telegram sends. `EVAL_CASES=list,failure` selects a smaller rerun. Reports go under `.local/evals`; output must remain local.

Nine scenarios were reviewed: greeting/sticker, empathy, playful teasing, explanation without mutation, conditional capability, unsupported calls, email-related scheduling advice without misrouting, Calendar list and Calendar provider failure. First passes exposed boilerplate wording, repeated model drafts and provider request limits. Tone examples and stream handling were revised. The final two Calendar reruns succeeded with real model calls and fake data; server receipts were chosen over model prose (including a model-invented Calendar link). Provider limits are still possible; this is a regression suite and reviewed sample, not a guarantee for every phrasing. Existing persona/history is reused; no extra classifier model or vector database is introduced for ordinary conversation. Optional expression tool calls can add a model continuation and tokens.

### Reported-chat regression (2026-11-06, 15:07–15:10 Vietnam)

The visible Telegram conversation exposed three additional failures: a relative Calendar query with a doubled UTC offset, an overly stern response to harmless teasing, and a fast-path event title containing the conversational preface instead of the subject in the second sentence. The shortcut now accepts only single-clause commands; compound requests go through semantic tool selection. Simple relative Calendar ranges are anchored by the server in Vietnam time; explicit dates and partial-day/complex ranges are preserved for semantic parsing. Empty results must never be generalized beyond their queried range or source. Persona examples emphasize dry humor without reprimanding ordinary banter. Existing incorrect pending previews are not confirmed or replayed by this fix.

## Plain-language confirmation update (2026-11-06)

Supersedes earlier impact-only Calendar confirmation notes above: clear personal Calendar creation/update now executes without a second approval, even when the event is described as important. Importance remains stored metadata for the event. Calendar deletion always requires an explicit confirmation; changes notifying guests also retain confirmation. Hypothetical requests and previews remain previews. Other Google services retain their existing action rules.

Handy `/start`, `/help` and `/tools` now use short Vietnamese onboarding/help rather than developer tool lists. Ordinary system failures use actionable plain-language messages. Confirmation text omits technical labels, impact classifications and nonce codes. Inline buttons submit a bot-scoped callback; the same current action can also be approved with a short exact phrase such as “đồng ý”, “xác nhận”, “xóa đi”, or cancelled with “hủy”/“không xóa”. Longer messages, negations and changed instructions are not treated as approvals. No pending action means an acknowledgement is just conversation.

Pending state is bound to the private bot/chat/sender and authenticated Skull account, expires after ten minutes, and refers to the latest preview. Callback sender/chat, account, bot operation allowlist and backend one-use action claim are all checked. Expired/superseded buttons cannot execute. Cancellation atomically changes pending to cancelled; confirmation still atomically claims pending to executing. Both remove visible buttons when their message ID is known. Completed confirmations add the factual result to recent history. Legacy `/confirm` remains for compatibility but is no longer presented by Handy. Google operations remain unavailable in group conversations.

Explicit single-time “today/tomorrow” Calendar creation requests now also enforce their Vietnam-local timing at the tool boundary, preserving the semantically selected title. This prevents a model-proposed 21:00Z from becoming 04:00 the next day when the user asked for 21:00 Vietnam time. Ambiguous/multi-time/explicit-date or guest/recurring requests remain with the existing semantic path. Build and 278 tests passed for the confirmation/language update.

## Slow-server/button transport reliability (2026-11-06)

Production Telegram polling now uses an Atlas-backed `TelegramInbox`, shared by the main bot and character pollers. Polling acknowledges callback queries and shows a temporary processing keyboard without waiting for a model or Google operation. An update is upserted by `(botId, updateId)` before the Telegram cursor advances. Workers process up to two different chats per bot concurrently, preserving order within each chat in the supported single-server deployment. Idle workers wake on enqueue/completion, with a 15-second recovery check rather than aggressive database polling. The loading keyboard is applied before making the row runnable so it cannot overwrite a fast completion.

Pending inbox rows survive restarts. Active rows have a renewable lease. Interrupted/expired processing rows are marked uncertain and disclosed rather than replaying possible external writes. Clean shutdown preserves enough state for the next startup to report interruption. Finished payloads are removed; retained inbox records expire after seven days. This does not introduce Redis or an additional service on the A51. This is a single-active-poller deployment, not a distributed multi-server chat-lock implementation.

Google confirmation receipts are encrypted and retained with the existing action lifetime. A repeated, owner- and operation-scoped approval of a succeeded action returns its saved result; executing and uncertain states do not repeat the Google write. Repeated/old button presses receive a state explanation rather than being treated as a fresh instruction. This cannot promise exactly-once delivery across Google, Telegram and Atlas during a network partition: if Google commits but the response or result persistence is lost, the state remains uncertain and the user is told to check the calendar. No blind write retry is added.

Regression coverage includes immediate callback acknowledgement during a blocked handler, persistence before cursor advancement, pending-row restart recovery, chat serialization with cross-chat progress, stale mutation non-replay, and cached/ongoing/uncertain confirmation behavior.
