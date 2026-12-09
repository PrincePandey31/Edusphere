# Phase 15 – API documentation and assessment evidence

This phase addresses Assessment 13 of the project brief. I documented the Express API without changing the running application or database. The reference describes 49 operations, their authentication requirements, request inputs, representative response codes, and relevant state restrictions. It is based on the implemented route modules, not a proposed new API.

## How to use it

- Open `docs/api/index.html` for the offline API reference. Import `docs/api/openapi.json` into an OpenAPI 3.1-compatible viewer such as Swagger Editor for a Swagger-style view. Do not paste credentials into a hosted viewer.
- Import both Postman files and select the EduSphere local environment. Set `publicOrigin` to the exact current `PUBLIC_ORIGIN` in `deploy/.env`; `baseUrl` can stay `http://localhost:8085` for local requests. Enter a synthetic demo password as a private environment value, then send Authentication/login. The login/refresh scripts save tokens in your local environment. Log out and clear tokens afterwards. Never export populated secrets. Change the login email to the appropriate role for staff operations.
- Select requests individually: the collection is a reference, not a sequential full workflow runner. Use an isolated synthetic dataset for mutations and negative cases. Replace blank IDs using actual responses; reuse request keys for retry tests. Set a future calendar date; sandbox payment signing is deliberately manual and must remain disabled on public deployment. See `scripts/phase11/simulate-payment.ps1` for local signature generation.
- Run `node scripts/phase15/check-contract.mjs` for source-route parity, Postman operation names and tool definitions. Run `node scripts/phase15/smoke.mjs` for local gateway checks. Set `EDUSPHERE_PHASE15_PASSWORD` temporarily for authenticated learner checks; it is not stored in evidence.
- Export the running internal FastAPI specification using `scripts/phase15/export-analytics.ps1`. Internal `/v1` routes require `X-Internal-Token`; generated schemas describe that header as a parameter, but the service actually rejects missing/incorrect tokens. Do not expose analytics directly on the internet.

## AI and agent contracts

`AI_ENABLED`, `AI_PROVIDER`, `AI_MODEL`, `AI_BASE_URL`, `AI_API_KEY`, `ANALYTICS_SERVICE_URL` and `ANALYTICS_INTERNAL_TOKEN` configure the assistant; `AGENT_ENABLED` controls planning. The default provider is deterministic `mock`. The optional `openai-compatible` provider is not required for a demonstration. The assistant uses `learning-assistant-v1` and `hash-128-v1`; it retrieves at most four candidate chunks from at most 30 unlocked lessons, validates source membership and the selected extractive quotation, and rechecks lesson access. It returns a no-evidence response when appropriate. Provider failure may fall back to mock; internal service or validation failure returns 503. Assistant requests are limited to 12/minute; the feedback endpoint is separately authenticated. The database records scoped embeddings and request metadata (provider, outcome, latency, feedback), rather than full assistant question/answer transcripts in the AiRequest model. No automatic retention/deletion policy is implemented. Keep logs and provider requests private; external provider retention depends on its configuration and terms.

The `study-plan-v1` planner uses the two existing read-only tools in `agent-tools.json`, scoped to the authenticated learner's enrollment. The run states are CREATED, AWAITING_APPROVAL, NO_WORK, APPROVED, REJECTED and STALE. Creation is keyed by enrollment, user and requestKey. Repeating a matching decision is safe; inconsistent state or changed minutes conflicts. Approval rechecks the plan; it does not complete lessons or alter grades, attempts, certificates or access permissions. The agent routes share a 40/minute limiter. No separate MCP server or unrestricted tool execution is claimed.

```mermaid
sequenceDiagram
  participant L as Learner
  participant A as Express API
  participant D as PostgreSQL
  participant P as Internal Python service
  L->>A: JWT + question
  A->>D: Validate own enrollment and unlocked content
  A->>P: Index bounded documents
  A->>D: Retrieve scoped vector candidates
  A->>P: Grounded answer selection
  A->>A: Validate quote and recheck access
  A-->>L: Answer, source and request ID
  L->>A: Create and advance study-plan run
  A->>D: Read progress and available lessons
  A-->>L: Proposal awaiting approval
  L->>A: Explicit approval or rejection
  A->>D: Revalidate and persist decision
  A-->>L: Updated run state
```

## Evidence and limitations

Capture actual contract check output, smoke result JSON, generated internal API spec, CI result and screenshots of successful Postman calls (hide credentials and tokens). The contract checks compare known route registration patterns, not complete runtime response validation. Several response data objects remain intentionally open; the request schemas and main error/state conditions are documented. The existing Phase 3–12 integration tests are the primary business-rule verification. Video is mock metadata, attachments are database-backed, and payments/email are sandbox simulations. Phase 14 temporary public HTTPS/self-hosting is not permanent cloud hosting. Do not claim production availability or test success without execution. Complete final incident and recovery evidence in Phase 16.
