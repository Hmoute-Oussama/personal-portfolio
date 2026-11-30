# Personal AI Agent — Threat Model

**Updated:** 2026-11-30  
**Status:** Implemented-control baseline; live integration and production verification remain pending.

## 1. Scope and security objectives

This model covers the portfolio assistant, its Next.js browser-for-frontend (BFF) boundary, private FastAPI service, PostgreSQL data, Qdrant retrieval, optional Microsoft Graph/Power Automate/email integrations, and deployment configuration.

The assistant must:

1. Answer only from verified portfolio evidence and clearly bounded model behavior.
2. Never expose owner calendar contents, credentials, private records, or server configuration.
3. Require application-level authorization and explicit confirmation for side effects.
4. Treat visitor input, retrieved content, model output, and third-party responses as untrusted.
5. Preserve availability under malformed input, streaming abuse, and repeated requests.
6. Limit personal-data retention and support verified deletion without orphaned external events.

The model does not claim protection against a compromised host, malicious privileged database administrator, compromised Azure/Microsoft tenant, or compromised dependency supply chain.

## 2. Assets

| Asset | Sensitivity | Primary protection |
| --- | --- | --- |
| Portfolio facts and public project data | Public | Canonical source and provenance tracking |
| Visitor identifiers, conversations, meeting details | Personal data | Hashed identifiers, ownership checks, retention, erasure |
| Calendar free/busy and owner mailbox | Confidential | Server-side Graph adapter, privacy filtering, application permissions |
| Access tokens, client secrets, webhook signatures | Secret | Server environment/secret storage, redaction, never sent to browser |
| Confirmation tokens and idempotency keys | Security-sensitive | Signed/expiring confirmation tokens and persistent uniqueness constraints |
| Audit records and integration events | Security-relevant | Sanitized metadata, restricted database access, retention policy |
| Availability of the assistant and booking flow | Operational | Body, rate, stream, timeout, and concurrency limits |

## 3. Trust boundaries

```mermaid
%%{init: {"theme":"dark","themeVariables":{"background":"#111713","primaryColor":"#1b241e","primaryTextColor":"#eef2e9","primaryBorderColor":"#506454","lineColor":"#91a58f","fontFamily":"monospace"}}}%%
flowchart LR
    U["Untrusted visitor<br/>messages · browser input"] --> B["Next.js BFF<br/>origin · cookie · size · proxy"]
    B -->|"Internal bearer token"| A["FastAPI<br/>auth · rate · validation · SSE"]
    A --> M["Foundry model<br/>untrusted inference"]
    M --> T["Tool authorization<br/>allowlist · budget"]
    T --> K["Public portfolio evidence<br/>untrusted retrieval data"]
    A --> D[("PostgreSQL<br/>personal and audit data")]
    A --> Q[("Qdrant<br/>public embeddings")]
    A -->|"Confirmed actions only"| G["Microsoft Graph<br/>calendar · mail"]
    A -->|"Authenticated event"| F["Power Automate<br/>optional workflow"]
```

Data crossing from the model, retrieval store, or external providers into a tool, log, database, or response is validated and sanitized at the receiving boundary. LLM output is never treated as an authorization decision.

## 4. Actors and capabilities

| Actor | Capability | Assumption |
| --- | --- | --- |
| Anonymous visitor | Submit prompts, create/resume their own session, request meetings, replay requests | Cannot read server secrets or other visitors' records |
| Malicious visitor | Automate requests, tamper with IDs/tokens, submit injection payloads, abuse streams | Subject to network-level and application-level limits |
| Stolen browser cookie/session pointer | Attempt to reuse a visitor session | Signed cookie is HTTP-only; conversation ownership is rechecked server-side |
| Compromised model or retrieval document | Emit instructions, unsafe links, fabricated claims, or excessive text | Cannot execute tools outside the server allowlist or perform side effects directly |
| External integration | Return errors, delays, duplicate callbacks, or inconsistent state | Outcomes are recorded; ambiguous side effects are reconciled rather than blindly retried |
| Privileged operator | Apply migrations, configure secrets, run retention | Trusted but actions should be auditable and least-privilege |
| Dependency/package attacker | Attempt supply-chain compromise | Mitigated by pinned dependencies and future CI/dependency review, not fully eliminated |

## 5. Abuse cases and controls

| Threat | Abuse case | Implemented control | Verification |
| --- | --- | --- | --- |
| Cross-visitor access | Change a conversation, request, meeting, or confirmation identifier | Visitor-hash ownership checks; signed confirmation token; service auth for internal routes | Backend tests, including mocked cross-session and confirmation cases |
| CSRF/origin abuse | Trigger booking or deletion from another site | Same-origin checks at BFF and FastAPI; SameSite strict cookies; explicit confirmation | Backend origin tests and frontend route tests |
| Confirmation replay | Retry a booking after a timeout or double-click | Stable scheduling key, persistent idempotency state, request locking, fresh availability check | Mocked duplicate/unknown-outcome tests |
| Calendar privacy leak | Ask the assistant who the owner is meeting or return raw free/busy details | `getSchedule` adapter returns availability codes only; slots are server-derived; no raw-event tool | Mocked Graph tests |
| Unauthorized side effect | Prompt the model to create events, send mail, or invoke workflows | Side effects are deterministic service operations; model only prepares requests | Tool allowlist tests and meeting workflow tests |
| Tool abuse | Invoke shell/SQL/private tools or exceed the tool budget | Agent Framework middleware authorizes before execution and aborts denied calls | Test proves an unauthorized shell tool never executes |
| Direct prompt injection | Override security instructions | Mandatory security instructions appended after configurable instructions; model has no privileged side-effect tools | Deterministic instruction tests |
| Indirect prompt injection | Hide instructions in retrieved portfolio/GitHub content | Retrieval content is length-bounded and structurally delimited; instructions inside evidence are explicitly ignored | Delimiter and escaping tests |
| Fabricated credentials or availability | Claim unsupported achievements or unverified slots | Canonical tools, grounded retrieval/citations, application-level availability verification | Retrieval and scheduling tests; live model evaluation pending |
| Secret disclosure | Return tokens, cookies, webhook signatures, or nested secrets in logs/errors | Recursive redaction, safe metadata, sanitized provider errors, server-only configuration | Recursive redaction tests |
| XSS | Render model output or citations as HTML | React renders text; citation URLs are restricted to HTTP(S); CSP and security headers | Frontend parser tests and browser checks |
| Request-body abuse | Send oversized chunked bodies or false content lengths | Actual streamed byte accounting at BFF and ASGI middleware; bounded replay | Frontend and backend body-limit tests |
| Rate/concurrency abuse | Exhaust database, model quota, memory, or streams | PostgreSQL atomic visitor rate limits, BFF IP limits, global stream semaphore, per-conversation locks | Focused tests; real-database contention tests pending |
| Excess generation | Stream unbounded text or tool activity | Aggregate response character cap, tool-call budget, provider timeouts, bounded history | Response-cap test coverage still to be expanded |
| Replay/duplicate webhook | Repeated Power Automate callback changes execution state | Service authentication, matching execution/idempotency key, persisted callback state | Callback tests |
| Unsafe retention | Keep conversations or meeting requests indefinitely | Configurable expiry, transactional purge CLI, expired-conversation deletion | Migration rendering and unit tests; real-database purge test pending |
| Incomplete erasure | Delete local visitor data while active Graph events remain | Row locks, external cancellation first, fail closed on unknown cancellation, database cascades, audit record | Real-database erasure/cascade test pending |
| Dependency/host compromise | Malicious package or container escape | Pinned Python dependencies, hardened containers, private data services, no arbitrary-code tool | CI/image scanning and host hardening pending |
| Secret sprawl in deployment | Reuse admin secret for visitor cookies or publish database ports | Separate visitor signing secret, no published PostgreSQL/Qdrant/backend ports, secret interpolation | Configuration review and Compose runtime verification pending |

## 6. Privacy and data lifecycle

- A visitor receives an opaque signed identifier. The database stores a hash, not the signed cookie value.
- Conversation IDs are session pointers, not authorization credentials.
- Conversation retention defaults to 30 days; meeting-request retention defaults to 365 days. Both are configurable.
- The current conversation can be deleted immediately, including after it expires.
- The visitor-erasure endpoint cancels verified external calendar events before deleting local visitor records. If external cancellation cannot be verified, erasure fails closed.
- Retention cleanup deletes expired conversations and meeting requests transactionally and cancels external events before removing expired confirmed meetings.
- Audit records use actor hashes and sanitized metadata. Erasure does not create a new permanent visitor profile.
- The retention worker is an explicit command: `python -m app.privacy`. A production scheduler is still required.

## 7. Deployment requirements

Before production use:

1. Rotate/revoke the previously exposed Supabase personal access token. The application needs only `DATABASE_URL`.
2. Apply Alembic migrations through a privileged migration path; the runtime application user should not require `CREATE` on `public`.
3. Set independent strong values for `ADMIN_SESSION_SECRET`, `AGENT_SESSION_SECRET`, `AGENT_VISITOR_SECRET`, and `AGENT_INTERNAL_TOKEN`.
4. Keep FastAPI, PostgreSQL, and Qdrant off public browser routes. Only Next.js should be internet-facing.
5. Configure HTTPS and a canonical `APP_URL`; enable HSTS only behind correct HTTPS termination.
6. Configure Azure, Graph, Qdrant, Power Automate, and email independently and report each as unconfigured until a real operation succeeds.
7. Schedule retention cleanup and monitor failures without logging personal data or secrets.
8. Add CI dependency/image checks, production monitoring, backups, and restore verification.

## 8. Residual risks and open verification

- CSP currently permits `'unsafe-inline'` for Next.js bootstrap/JSON-LD and existing inline styles. A nonce/hash-based policy remains future hardening.
- Live Azure inference has not been evaluated for hallucination resistance, latency, or cost under adversarial prompts.
- Live Graph, Teams, mail, Qdrant Cloud, and Power Automate behavior is unverified.
- Docker Desktop is unavailable in the current environment, so Compose startup, private networking, and health checks are not verified.
- PostgreSQL/Qdrant integration tests against real services are still required for concurrency, cascades, retention, and erasure.
- No claim is made that delivery to Power Automate or a remote provider is exactly-once. Application idempotency and flow-side deduplication remain necessary.
- Compromise of the host, database administrator, Microsoft tenant, or dependency supply chain is outside the application's complete control.

## 9. Verification evidence

Verified on 2026-11-30:

- Backend pytest: 66 passed.
- Focused security tests cover pre-execution tool denial, tool budget, instruction precedence, retrieval delimiting, recursive redaction, production secret validation, actual chunked-body limits, and origin rejection.
- The new meeting-retention Alembic migration renders valid upgrade and downgrade SQL offline.
- Earlier frontend verification: 34 Vitest tests passed; TypeScript and ESLint passed; mocked browser flows were checked at desktop and mobile sizes.
- No live external integration or production deployment is claimed by this document.
