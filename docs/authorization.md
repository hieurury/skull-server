# Trusted authorization: phase 2

## Identity and tools

AuthGuard supplies the authenticated account, user and current permission level.
AppService validates that principal and passes it in server-owned RunnableConfig
through the administrator and delegated agent graphs. Tools read it with
`principalFromConfig`; caller IDs and permission levels are no longer model
arguments. Missing or invalid context fails closed. Prompt text has no authority.

`authorizedTool` enforces authentication and minimum permission before executing
handlers. Task/plan services also check permission, so REST requests and agent
tools follow the same rules: level 0 may read its own data; levels 1–3 may write
their own tasks/plans. Level 3 alone does not grant access to another user's tasks.
User administration tools require level 3; profile changes require at least level
1 and another user's profile requires level 3.

## Ownership and input validation

Task/plan service inputs are validated with Zod and unknown fields are stripped.
Update payloads cannot change userId, accountId, _id or inject MongoDB operators.
Plan creation/update verifies every referenced task belongs to the caller before
writing; duplicate and malformed references are rejected. Task updates verify a
new plan belongs to the same user. Legacy foreign task references in a plan do
not expose foreign task details. Write filters retain ownership constraints.

This does not introduce group sharing: all current task/plan access remains
personal. Workspace authorization and Google integration are subsequent phases.
Existing task/plan relationship updates are not transactional; a database error
midway through multiple writes can still require reconciliation.

## Sessions

`JWT_TTL_SECONDS` is optional, defaults to 86400 (one day), and must be an integer
between 60 and 604800. Both issued tokens and verification use the limit. This
also rejects old 100-year tokens older than the configured maximum age. Users
with expired sessions must sign in again; no refresh-token endpoint is added.

## Validation

Offline tests cover forged caller arguments, absent context, real administrator
access, trusted identity propagation through real nested LangChain graphs,
level-zero REST writes, cross-user task operations, foreign plan references,
legacy population filtering, mass assignment, input validation and old JWTs.
Run `pnpm exec jest --runInBand`, `pnpm exec tsc --noEmit`, and `pnpm run build`.
Live Gemini requests and MongoDB integration are not part of these tests.
