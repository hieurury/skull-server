# Agent execution: phase 1

The HTTP endpoint and SSE event shape are unchanged. `call_agent` is now the only
place that invokes a specialist. Its nested callbacks feed the administrator's
stream; AppService translates those events without starting a second run.

- Each administrator run receives a fresh delegation tool with its own `MAX_HOPS`
  budget. The slot is reserved before awaiting, including parallel calls.
- Child runs inherit callbacks and cancellation, plus `skull_agent` metadata used
  to attribute text, emotions and usage. JavaScript v2 events do not require
  `parent_ids` for attribution.
- Completed model invocations contribute usage once per model run ID, including
  administrator calls. Usage unavailable from a failed/aborted provider request
  cannot be reconstructed.
- The first text timeout remains 45 seconds. A total deadline of 180 seconds also
  applies after text begins. Disconnects and deadlines abort the underlying run.
  Cancellation is cooperative: a database write already committed cannot be
  rolled back, and custom tools must honor the signal to stop ongoing work.
- Administrator graph execution is additionally capped at 32 recursion steps.

## Verification

Run `pnpm exec jest --runInBand` and `pnpm run build`.

Offline tests use real LangChain graphs, tools and callbacks with scripted models.
They cover one write per delegation, matching displayed/tool-returned results,
parent/child usage, parallel attribution, emotions, independent delegation
budgets, unknown agents, failures, timeout and disconnect cleanup.
No Gemini requests or live database writes are needed for these tests.

## Next phase

Identity is still included in prompt context for compatibility. This is not a
security boundary. Replace model-supplied caller identity and permissions with
trusted execution context, enforce service authorization, and fix cross-user
ownership checks before opening access to more users. No Telegram or Google
Workspace integration is included in this change.
