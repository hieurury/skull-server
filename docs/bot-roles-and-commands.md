# Bot roles, tools and access

Source of truth: `src/agents/policy/bot-policy.ts`. Personality stays separate from functional ownership. All four share login/linking and emotion infrastructure, not business tools. A private bot stays itself and points to the configured colleague URL for another bot's task.

## Google tools available in private Telegram chat

| Bot | Tools | Scope |
| --- | --- | --- |
| Skull | `gmail_search`, `gmail_read`, `gmail_prepare_send` | `gmail.readonly`, `gmail.send` |
| Spirit | `drive_list`, `drive_read_text`, `docs_read`, `docs_prepare_create`, `docs_prepare_append`, `drive_prepare_create_text`, `drive_prepare_replace_text` | `drive.file` |
| Handy | `calendar_list_events`, `calendar_prepare_event` | `calendar.events`; existing readonly scope can list events |
| Keeper | None | No mailbox, file or calendar content access |

Examples: Skull: “Tìm email chưa đọc tuần này”; “Soạn email gửi a@example.com, tiêu đề …, nội dung …”. Spirit: “Tạo Google Docs tên Ghi chú”; “Đọc Docs có ID …”; “Thêm … vào Docs có ID …”. Handy: “Xem lịch 7 ngày tới”; “Tạo lịch họp ngày … từ … đến … múi giờ Việt Nam kèm Meet”. Keeper: “Xem hạn mức và quyền của tôi”.

A prepare tool does not perform a Google write. The server sends the exact validated preview, then the user must send `/confirm <code>` in that same bot's private chat within ten minutes. There is no model-callable confirmation tool. Atomic database claims bind confirmations to user, Skull account, Google connection, allowed bot operation, status and expiry. Replay is refused. Unknown network outcomes cannot be automatically retried; inspect Google first. Chat previews are limited to 5000 serialized input characters. Callback errors and provider errors do not expose credentials.

Reads use the authenticated Telegram sender → shared Skull link → active Skull account → that user's Google connection. Neither an admin role, a forwarded message, a model argument nor another bot can supply a different owner. Tools are assembled per character by the backend, not selected by model claims.

Drive covers app-created/explicitly app-authorized files, not all Drive content. Current Docs writes append text, not arbitrary formatting. Plain text files are limited to 200 KB; Gmail supports plain text without attachments/CC/BCC, no persisted Gmail drafts. Event creation can invite guests and request Meet; Google may return conference creation pending. Users must check guests/content in the preview.

## Existing non-Google tools

- Spirit: `get_weather`, `scrape_outage_schedule`.
- Handy: `get_current_time`; `list_tasks`, `create_task`, `update_task`, `delete_task`; `list_plans`, `get_plan_detail`, `create_plan`, `create_plan_with_tasks`, `add_task_to_plan`, `delete_plan`. These are Skull's internal tasks/plans, not Google Calendar or Google Tasks; do not report them as Google writes.
- Keeper: `get_user_info`, `update_user_profile`; admin-only `list_all_users`, `create_user`, `delete_user`, `freeze_user`, `adjust_user_quota`; `check_working_hours` is contextual personality support, not an authorization gate. Mutations retain their existing backend authorization. Never auto-punish a user merely for asking without sufficient permissions.
- Every character has its own `express_emotion` implementation.

## Commands

| Command | Context / effect |
| --- | --- |
| `/start`, `/help`, `/tools` | Private: per-bot role, real tools, examples and unfinished features |
| `/connect` | Private: login/link Telegram and authorize Google |
| `/google` | Private: current Skull/Google identity and granted capabilities |
| `/id` | Private: sender's Telegram ID |
| `/link <code>` or a link-code start URL | Private: consume a sender-bound, one-time Skull linking code |
| `/confirm <code>` | Private: execute exactly the prepared Google action, with receiving-bot operation allowlist |
| `/new` | Private: reset current bot conversation; for groups use `/new@username` |
| `/unlink` | Private: disable shared Skull↔Telegram link and clear Telegram conversation histories; does not revoke Google OAuth |
| `/chat@username <text>` / `@username <text>` / plain character name / reply | Approved group: call one character for conversation; Google tools are not exposed in groups |
| `/groupid@username` | Group: report group ID |

Tool names are model functions, not slash commands. Natural language triggers the tools; only the listed slash commands are implemented.

## Permission levels

- 0: existing self-profile/status/internal-read capabilities and conversation only; Google tool execution and mutations are denied by backend.
- 1–2: own Google data after consent, own internal tasks/plans and permitted profile fields, within account quota. No access to another user's account or Google data.
- 3: Skull account administration through Keeper. This never grants another user's Google permissions. Existing admin quota exemption is unchanged.

## Not yet implemented

Automatic important-mail notifications, scheduled Calendar reminders, autonomous background participation, Google Calendar update/delete, Meet lifecycle APIs beyond event conference creation, Gmail attachments and persisted drafts, Drive sharing/deletion/full-format editing, chat file selection/Picker handoff, dedicated security audit/monitoring, and Administrator dispatch with Google tools in Telegram groups. No background jobs or Google watches are created merely by role assignment.

Administrator routing prompts use this role policy and favor one specialist per task. They no longer add random extra agents or automatic reprimands. Group Google operations remain unavailable; route users to the appropriate private bot until group confirmation/privacy behavior is implemented.

Calendar/default Handy turns expose only time/emotion and Google tools. MongoDB task/plan tools are only exposed when the current user request explicitly concerns internal tasks/checklists/plans. An appointment or generic Calendar request does not receive `create_task`/`create_plan`, so it cannot silently substitute an internal schedule when Google is unavailable. Old internal records remain unchanged. Missing event end time/duration must be requested before preparing a Google event. Automatic reminders remain unavailable.

## Autonomy defaults (supersedes blanket confirmation above)

All four specialists and Administrator use the shared autonomy policy in `src/agents/policy/autonomy.ts`: work toward the goal using available tools, search before asking for IDs, use reversible defaults, ask only material unresolved questions together, and report actual results. The policy does not add missing APIs or background jobs.

Private Google chat tools receive the current authenticated user's message from the server. Explicit, non-hypothetical requests to create a personal Calendar event (no guests), a new Google Doc or a new text file can complete immediately through the same owner-bound single-use action claim. Tool results distinguish completed writes (`success`) from pending previews (`google_preview`). Calendar end time is optional at the chat-tool boundary and defaults to start + 60 minutes; provider validation still requires a valid time range. Default timezone is Asia/Ho_Chi_Minh, with no invented attendees. Missing start/date or ambiguous targets still require clarification. Backend does not auto-confirm Gmail sends, guest invitations or edits to existing files. Read-only/hypothetical/negative requests are not treated as write authorization. Repeated identical tool writes in the same turn reuse the result; uncertain writes are not automatically retried.

This policy uses explicit common Vietnamese creation phrases conservatively. Unrecognized wording falls back to a preview; it is not an unrestricted background agent. Role boundaries, active-account checks, scope checks, quotas and ownership are unchanged. Permissions, deletion and destructive account administration are not widened by this change.

For straightforward private Handy appointments with a single time and explicit today/tomorrow (including “tạo lịch họp vào 4h chiều nay”), a deterministic parser calls the owner-bound Calendar tool before model generation, after existing quota checks. It sets the subject from the request (fallback Họp/Lịch hẹn), 60-minute duration unless specified, Asia/Ho_Chi_Minh, no guests and no Meet. Complex, negative, past, multi-time, invitation or ambiguous requests fall back to the agent; no stale request is replayed on deployment. A provider failure is reported rather than creating a MongoDB substitute. This narrow path guarantees the demonstrated behavior without relying solely on a system prompt; it does not guarantee all natural-language requests can be parsed without clarification.

## Calendar event editing and deletion

Handy now also exposes `calendar_get_event`, `calendar_prepare_update` and `calendar_prepare_delete` in private chat. Existing `calendar.events` OAuth scope already authorizes these operations; no new scope is required. Requests target an event on the caller's primary calendar, never delete/clear a calendar or alter ACLs. Updates currently support title, description, and paired start/end with timezone. Find event IDs through the list/get tools rather than asking the user to obtain them.

Prepare retrieves the actual event and stores an encrypted snapshot plus its etag. The user receives the real title/time and proposed change; `/confirm` executes with an `If-Match` condition. If the event changed, Google rejects the write instead of silently deleting/editing the newer version. No automatic retry on an uncertain write. Existing guests receive change/cancellation notices, disclosed in the preview. Recurring masters (whole-series edits/deletions) are refused; a selected single occurrence can be modified. Existing owner/scope/bot-operation controls apply. Prior statements that all Calendar editing/deletion is unavailable are superseded by this section.

## Impact-aware confirmation and pixel receipts

Current policy supersedes blanket confirmation for Calendar edits/deletions. Google actions store `impact`: `low`, `normal` (default), `important`, `critical`. It is derived by the server from the current user message, operation effects and existing Calendar metadata, not a model-supplied owner/permission/impact argument. Normal/low explicitly requested personal event creation, edit/deletion and document append can run immediately. Important/critical actions require confirmation. Gmail sending and guest notifications have an important floor; destructive file replacement has a critical floor. Important stored event impact cannot be downgraded by a casual follow-up. New Calendar events persist the level in private `skullImpact` extended properties; edits preserve other private properties. Existing events use stored level or a conservative title inference; classification is heuristic, not a comprehensive understanding of every real-world consequence. Non-Google RBAC operations keep their existing backend permission checks.

Successful automatic writes emit a server receipt instead of relying on model narration. Handy Calendar receipts use editable templates in `src/telegram/pixel-templates.ts`: monospace pixel status, title, compact Vietnam time and labeled Calendar link. Telegram does not support custom CSS/fonts, so the theme uses supported inline code and symbols. Google previews show a single short confirmation card; duplicate model prose is suppressed. This is a data-driven template layer, not a CMS web app. No previous messages or pending actions are replayed on deployment.
