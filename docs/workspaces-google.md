# Workspaces and Google OAuth foundation

This stage adds workspace management and an optional OAuth connection boundary.
It does not upload files, create Calendar events, edit Docs, or connect Telegram
yet. Existing chat/task APIs retain personal authorization; workspace membership
does not change access to their data.

## Workspace API

All endpoints require the existing bearer JWT. Write operations require account
level 1 or higher. System level 3 does not bypass workspace membership.

| Method and path | Input | Result |
| --- | --- | --- |
| POST /workspaces | `{ "type": "personal", "name": "Mine" }` | Idempotent personal workspace per owner |
| POST /workspaces | `{ "type": "group", "name": "Thesis team" }` | New group owned by the authenticated user |
| GET /workspaces | — | Only owned/member workspaces |
| GET /workspaces/:id | — | Workspace details for members |
| PUT /workspaces/:id/members | `{ "userId": "<existing user ID>", "role": "member" }` | Owner/admin adds a member or sets admin/member role |
| DELETE /workspaces/:id/members/:userId | — | Owner/admin removes a member |

Owners cannot be removed or demoted through membership endpoints. Personal
workspaces cannot be shared. Groups support up to 50 additional members. The
server assigns ownership and validates target IDs; request bodies cannot select
another owner. Telegram membership synchronization will be a separate adapter.

## Google Cloud setup

1. Use a Google Cloud project and configure its OAuth consent screen. For a
   development app, add your Google account to the configured test users.
2. Enable Drive API and Google Docs API for file/document capabilities; enable
   Calendar API when requesting Calendar access.
3. Create an OAuth client of type **Web application**. Register the exact callback
   URI, for example `http://localhost:3000/integrations/google/callback` locally,
   or `https://YOUR-HOST/integrations/google/callback` in deployment.
4. Copy `.env.example` to a local environment file and set `GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI`.
5. Generate `GOOGLE_TOKEN_ENCRYPTION_KEY` with `openssl rand -base64 32`, keep it
   outside source control, and retain it across restarts. Then set
   `GOOGLE_OAUTH_ENABLED=true`.

Google must allow the exact redirect URI. Non-local deployments require HTTPS.
With OAuth disabled or unset, the rest of the server can start normally. Missing
credentials or encryption configuration block authorization requests safely.
Public app verification and testing-mode token lifetime follow Google's rules;
review those before opening access beyond configured testers.

## Connection flow

- `GET /integrations/google` lists the authenticated owner's connection metadata
  and feature-enabled state. It never returns credentials.
- `POST /integrations/google/authorize` with `{ "capabilities": ["drive"] }`
  returns an authorization URL and sets a 10-minute HttpOnly, SameSite=Lax cookie.
  This request needs a bearer JWT and level 1+. Use a same-origin browser client
  and open the URL **in that browser**, preserving the cookie. Calendar can be
  explicitly requested using `["drive", "calendar"]`; it is not requested by
  default. There is no standalone login page or Telegram link flow in this PR.
- Google redirects to `GET /integrations/google/callback`. This public endpoint
  requires the matching cookie and one-use, unexpired state. It returns a small
  JSON confirmation; it never redirects to an arbitrary caller-supplied URL.
- `DELETE /integrations/google/:id` deletes local credentials and pending states,
  then attempts provider revocation. If `revokedAtGoogle` is false, remove access
  manually from your Google account's third-party connections page as well.

One Google account per local user is supported for this version. The same Google
identity cannot be linked to another local user. To switch Google identities,
disconnect first. Reauthorizing the same identity retains a previous encrypted
refresh token if Google omits a replacement. The auth library obtains fresh
access tokens from the refresh token internally; access tokens are not stored.
Revoked or expired provider grants require reauthorization.

## Scopes and resource boundaries

| Capability | Scope | Future adapter |
| --- | --- | --- |
| drive | `https://www.googleapis.com/auth/drive.file` | App-created or explicitly selected files, including Docs |
| calendar | `https://www.googleapis.com/auth/calendar.events` | Event operations; Calendar data stays in Google |

`openid` and `email` identify the selected Google account. The callback verifies
the signed ID token, nonce, access-token audience and granted scopes. Drive access
is per-file, not permission to search every file in a user's Drive. Docs operations
on allowed files can use drive.file; broad documents/all-Drive scopes are not
requested here.

The internal `clientForOwner` boundary checks authenticated ownership and scopes
before supplying a refresh-capable OAuth client. Never expose this client or its
credentials to models, logs or API responses. There are no arbitrary Google URL
proxy endpoints.

**Group access is not enabled by linking an account.** A subsequent storage PR must
bind each workspace to an explicit Drive folder/file catalog and, separately, a
Calendar ID. It must check membership, connection ownership, allowed resources
and write role on every operation. A workspace member must not receive a raw
Google client or access to the owner's private files/calendar. No automatic Drive
sharing or Calendar invitations occur during connection.

Google remains authoritative for file bytes, document contents and event data.
MongoDB stores workspace membership, encrypted connection credentials and future
resource references, not duplicate copies of those systems.

## Security and lifecycle

Refresh tokens and PKCE verifiers use AES-256-GCM with random IVs and associated
data binding them to owner/Google subject or OAuth state. MongoDB secret fields
are excluded from queries by default. OAuth state is hashed, expires after ten
minutes, has a TTL cleanup index, and is atomically consumed. Expiry is checked
in the query rather than relying on asynchronous TTL deletion.

Authorization generations prevent a stale/in-flight callback from recreating a
deleted connection or overwriting a newer consent attempt. An account frozen or
downgraded while consent is open cannot finish authorization. Local deletion
prevents future client retrieval even if provider revocation is unavailable;
already-running external requests cannot be rolled back.

Keep the encryption key stable. Rotation/keyring migration and automatic cleanup
of connections after deletion of a local account are not implemented here.
MongoDB unique/TTL indexes must be created in deployment; if autoIndex is disabled,
apply the indexes from the new schemas before enabling these APIs.

## Verification

`pnpm exec jest --runInBand`, `pnpm exec tsc --noEmit`, `pnpm run build`.
Tests use mocked MongoDB/provider boundaries, actual AES-GCM and Nest module
wiring. No real account, Google consent, refresh or MongoDB server is exercised.

Official references:
- https://developers.google.com/identity/protocols/oauth2/web-server
- https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- https://developers.google.com/workspace/calendar/api/auth
- https://developers.google.com/workspace/docs/api/auth

## Google connection page and Workspace APIs

Open `/integrations/google/connect` on the public HTTPS backend. The pixel-style page serves only Skull login and Google consent; Workspace operation forms are not exposed there. It requests Calendar write (`calendar.events`), Drive/Docs (`drive.file`), Gmail read (`gmail.readonly`) and Gmail send (`gmail.send`). Google displays the requested permissions before the user grants them. Existing readonly connections must grant the new capabilities before use. Google verification requirements still apply to sensitive/restricted scopes even in production.

The page keeps the bearer token in memory and clears the password on submission. OAuth retains its HttpOnly state cookie and PKCE protections. Browser callbacks redirect to a fixed success/error result page, excluding codes, states and provider error details; API clients retain JSON responses. Selecting another Google identity never silently replaces the existing connection. The page shows the currently linked email after login so users can select the matching identity. Disconnect/account switching and Workspace actions belong in the chat flow, which is not yet wired to these APIs. Keep the encryption key stable.

Supported operations:
- Calendar: list up to 30 events in a window of at most 93 days; create an event with optional guests and Google Meet conference. Google may return a pending conference; guest invitations are sent when guests are supplied.
- Drive/Docs: select an existing file with Picker, list app-authorized files, create/read/append a Google Doc, create/read/replace a small plain text file. `drive.file` covers files created or explicitly selected for this app, not every file the user can access. Binary files, attachments and document tabs are not currently supported.
- Gmail: search up to ten message IDs, read selected message headers/plain-text content, send a plain-text email. No attachments, draft editing, deletion or thread replies yet.

Write APIs require a prepared preview and one-time confirmation. Pending payloads are encrypted, owner-bound and expire after ten minutes. An atomic claim prevents replay. A provider/network failure leaves an uncertain action that cannot be retried with the same confirmation; check Google before preparing it again. These endpoints are not yet exposed as Telegram agent tools. Calendar syncing, scheduled notifications and automatic bot routing remain separate work.

Authenticated endpoints under `/integrations/google/:connectionId/workspace`: POST `read`, POST `prepare`, POST `confirm`, GET `picker`. Read and prepare bodies use a validated operation/data discriminated union; confirm accepts `{confirmation}`. All operations recheck the owning active account and connection scopes. Responses use `Cache-Control: no-store`.

### Picker configuration

Set `GOOGLE_PICKER_API_KEY` and `GOOGLE_CLOUD_PROJECT_NUMBER` in the backend `.env`. The API key, project number and OAuth client must belong to the same Google Cloud project. Enable Google Drive API, Google Docs API and Google Picker API, plus Calendar/Gmail for those features.

For a future browser Picker surface, API key website restrictions: public origin with `/*`, plus `https://docs.google.com/*`. API restrictions: Google Picker API and Google Drive API. Add the exact public console origin (without path) to the OAuth client's Authorized JavaScript origins. Keep the existing callback URI in Authorized redirect URIs.

Reference: https://developers.google.com/workspace/drive/picker/guides/web-picker-sample


Current per-bot Google tool wiring, permissions and commands: see [bot-roles-and-commands.md](bot-roles-and-commands.md). Google tools are now available in private Telegram chats only; earlier notes about all Telegram Google tools being unavailable are superseded by that document. Proactive notifications and group Google execution remain unfinished.
