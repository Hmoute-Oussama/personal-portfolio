# Personal AI Agent — Progress Log

## 2026-11-29 — Phase 1 complete

### Completed

- Audited the existing Next.js portfolio and confirmed the canonical public content lives in `src/config/portfolio.ts`.
- Confirmed the current environment: Node.js 24.18.0, npm 11.16.0, Python 3.14.6, Docker 29.4.2, Docker Compose 5.1.3.
- Verified current Microsoft Agent Framework Python packages:
  - `agent-framework-core==1.26.0`
  - `agent-framework-foundry==1.16.2`
  - `agent-framework-openai==1.18.2` as a transitive/direct inference option
- Verified the current Foundry client pattern using `FoundryChatClient` and `DefaultAzureCredential`.
- Verified async streaming events and the requirement to suppress reasoning content.
- Verified Graph application-only scheduling with `getSchedule`, event lifecycle APIs, `sendMail`, client credentials, and least-privilege permissions.
- Verified Qdrant async collection/upsert/query/delete APIs.
- Verified Power Automate HTTP trigger authentication, SAS secret handling, timeout, retry, and idempotency constraints.
- Created the architecture, repository structure, API contracts, data ownership model, security invariants, roadmap, and checklist.

### Decisions

- Keep the existing Next.js application as the public boundary.
- Add a separate FastAPI service under `backend/`.
- Reuse Supabase PostgreSQL for structured data and add agent-owned Alembic migrations.
- Use Qdrant for public portfolio embeddings.
- Do not register external side-effect operations as public agent tools.
- Require application-level confirmation and idempotency for meeting creation.
- Keep Azure, Graph, Qdrant Cloud, and Power Automate optional and fail closed until configured.

### Verification

- Repository inspected without modifying application behavior.
- Official Microsoft, Qdrant, and package sources consulted.
- No external AI or Microsoft 365 integration has been configured or live-tested yet.

### Next

Begin Phase 2: FastAPI foundation, PostgreSQL migrations, Qdrant, Docker Compose, and health verification.

## 2026-11-29 — Foundation, agent core, and RAG implementation

### Completed

- Added the FastAPI foundation, structured logging, sanitized errors, security headers, request limits, settings, and health/integration-status endpoints.
- Added async PostgreSQL access with Supabase pooler compatibility and TLS verification.
- Authored the agent-owned Alembic migration and validated upgrade/downgrade SQL rendering offline.
- Added Qdrant collection management, filtered upsert/delete, and public-only vector search.
- Added Docker Compose and container definitions for PostgreSQL, Qdrant, FastAPI, and Next.js.
- Implemented persistent Agent Framework sessions, bounded history, SSE streaming, safe event filtering, tool-call limits, timeouts, and sanitized failures.
- Exported canonical portfolio facts from `src/config/portfolio.ts` into `backend/data/portfolio.json`.
- Added Markdown, text, JSON, PDF, and public GitHub README ingestion with private-by-default file visibility.
- Added deterministic chunking, stable UUIDv5 point IDs, metadata-aware source fingerprints, Azure embeddings, ingestion state tracking, and stale-vector cleanup.
- Added snapshot/file/GitHub ingestion plus source list/delete commands.
- Registered the public portfolio knowledge-search tool only when Qdrant and embeddings are configured.
- Added sanitized citation propagation from tool results into SSE events and stored assistant messages.
- Added retrieval evaluation fixtures covering education, internship, certification, and unsupported-award questions.

### Verification

- Ruff formatting and lint: passed.
- Mypy: passed for 41 backend source files.
- Pytest: 26 passed.
- Canonical portfolio export regeneration: produced no diff.
- Alembic upgrade and downgrade SQL rendering: passed offline.
- Foundry agent and knowledge-tool construction smoke tests: passed without network calls.

### Not verified or blocked

- Docker Desktop's engine is unavailable, so Compose startup and container health checks remain unverified.
- The Alembic migration has not been applied to a live database.
- The Supabase application user has `USAGE` but not `CREATE` on `public`; production DDL still requires a privileged migration path.
- No live Azure AI Foundry, Qdrant, Microsoft Graph, Power Automate, or email integration has been configured or verified.
- The previously exposed Supabase personal access token still needs revocation; it is not required by the application at runtime.

### Next

Implement Phase 5 portfolio tools, then the deterministic meeting-request and Graph scheduling workflows.

## 2026-11-29 — Phase 5 portfolio tools

### Completed

- Added canonical profile, education, work-experience, certification, skills, project-list, and project-detail tools.
- Added a GitHub metadata tool restricted to canonical portfolio project slugs and repository URLs.
- Added strict Pydantic input validation, fixed-host GitHub requests, provider timeouts, optional server-side GitHub authentication, and sanitized unavailable responses.
- Registered all read-only portfolio tools with the Agent Framework allowlist.
- Added tool-execution persistence with bounded tool names, durations, outcomes, and empty safe-argument payloads.
- Made mandatory security instructions non-overridable by custom agent instructions.
- Added tests for canonical data separation, unsupported projects, GitHub allowlisting, secret-safe metadata, provider failure, tool logging, and unsupported-answer behavior.

### Verification

- Ruff formatting and lint: passed.
- Mypy: passed for 43 backend source files.
- Pytest: 34 passed.
- No live GitHub API call was required for the deterministic tests; the provider adapter is mock-verified only.

### Next

Implement Phase 6 meeting-request validation, consent, availability-slot derivation, confirmation tokens, and deterministic booking orchestration before connecting Microsoft Graph.

## 2026-11-29 — Phases 6 and 7 meeting scheduling and Microsoft Graph

### Completed

- Added validated meeting requests, consent capture, retention deadlines, visitor-scoped records, and idempotent request persistence.
- Added timezone-aware availability windows, working-hour policies, Graph free/busy normalization, bookable-slot derivation, and signed expiring confirmation tokens.
- Added explicit confirmation, fresh availability checks, stable Graph transaction IDs, prepared-action locking, replay-safe booking, cancellation, and unknown-outcome reconciliation.
- Added confirmation and owner notifications that cannot roll back a successfully confirmed booking.
- Added the Microsoft Graph client-credentials adapter with token caching, `getSchedule`, calendar CRUD, Teams event creation, app-only mail, and sanitized failure mapping.
- Added same-origin, authenticated Next.js BFF routes and bounded request validation for meeting workflows.
- Documented Entra registration, permissions, admin consent, mailbox access controls, and Teams prerequisites in [Microsoft Graph setup](integrations/microsoft-graph.md).

### Verification

- Alembic upgrade and downgrade SQL rendering: passed offline; not applied to the live database.
- Backend Ruff: passed.
- Backend mypy: passed for 47 source files.
- Backend pytest: 48 passed.
- Frontend Vitest: 21 passed.
- Frontend TypeScript and ESLint: passed.
- Mocked coverage includes successful booking, stale-slot conflict, replay without duplicate events, unknown-outcome reconciliation, notification failure, cancellation, cross-visitor rejection, Graph timeouts, and conflicts.
- Real Microsoft Graph, Teams, and mail access remains unverified pending authorized tenant credentials, permissions, licensing, and an end-to-end booking.

### Next

Implement the Power Automate adapter, stable idempotency keys, bounded retries, callback handling, workflow persistence, and degraded-mode tests.

## 2026-11-29 — Phase 8 Power Automate

### Completed

- Added a server-only Power Automate HTTP trigger client with SAS and Microsoft Entra authentication.
- Added the documented public-cloud Entra audience, token caching, HTTPS-only trigger validation, a 25-second default timeout, and bounded retries for retryable responses.
- Added stable execution IDs and idempotency keys in both request headers and JSON payloads.
- Added persistent workflow executions with accepted, failed, unknown, and callback-updated states.
- Added an authenticated callback endpoint that verifies execution ownership and records sanitized integration events.
- Wired optional `meeting.confirmed` dispatch after a verified booking without allowing workflow failures to roll back the meeting.
- Documented flow creation, service-principal restrictions, payloads, retry semantics, and callback setup in [Power Automate setup](integrations/power-automate.md).

### Verification

- Backend Ruff: passed.
- Backend mypy: passed for 51 source files.
- Backend pytest: 58 passed.
- Mocked coverage includes SAS requests, Entra audience and bearer headers, retry reuse of the same key, timeout-as-unknown, unconfigured and insecure URLs, duplicate suppression, workflow failure isolation, callback authentication, and unconfigured callbacks.
- No live Power Automate flow, tenant consent, or callback round trip has been verified.

### Next

Build the responsive assistant panel, session restoration, SSE stream parsing, safe tool activity, citations, deletion controls, and the complete meeting request/confirmation experience.

## 2026-11-29 — Phase 9 frontend agent experience

### Completed

- Added a global editorial-style assistant launcher and responsive conversation/meeting panel, hidden on `/admin`.
- Added explicit conversation consent, signed-cookie session creation and restoration, optimistic messages, SSE streaming, conversation deletion, and sanitized error states.
- Added a bounded SSE parser with chunk-boundary, CRLF, malformed-event, citation, URL-scheme, and unknown-event handling.
- Added safe tool-activity labels, validated source citations, keyboard-operated tabs, Escape-to-close, focus return, and reduced-motion behavior.
- Added the complete meeting request UI with one to three preferred windows, browser time zones, explicit consent, verified slot selection, availability refresh, booking confirmation, unknown-outcome reconciliation, cancellation, and notification status.
- Prevented stale request idempotency keys after editing meeting details and locked slot changes while a booking outcome is unknown.

### Verification

- Frontend TypeScript: passed.
- Frontend ESLint: passed.
- Frontend Vitest: 34 passed, including 9 SSE parser tests and agent validation coverage.
- Headless Chrome checks passed at 1440×1000 and 390×844 with no horizontal overflow.
- Mocked browser flows verified consent, streamed assistant text, tool activity, citations, edited-request key rotation, same-key/same-slot unknown-outcome retry, confirmed booking, cancellation, conversation deletion, tab arrow navigation, Escape focus return, and `/admin` hiding.
- Browser service responses were mocked at the Next.js API boundary; this verifies frontend behavior, not live Azure, Graph, Qdrant, email, or database integration.

### Next

Complete Phase 10 threat modeling, retention and visitor deletion controls, audit logging, authorization tests, and security hardening.

## 2026-11-30 — Phase 10 security and privacy controls

### Completed

- Replaced post-execution tool filtering with Agent Framework middleware that authorizes tool names and invocation budgets before execution.
- Added structural delimiting and length bounds for untrusted retrieved content.
- Added recursive secret redaction, production secret-strength checks, and a separate agent visitor signing secret.
- Added actual streamed-byte limits at both Next.js and FastAPI boundaries, plus backend origin validation.
- Added PostgreSQL-backed visitor rate limiting, a global stream semaphore, per-conversation locks, and aggregate response-size limits.
- Added transactional visitor erasure, retention purge logic, expired-conversation deletion, meeting-request expiry, and sanitized audit records.
- Added the visitor-erasure BFF route and an explicit “Erase my data” control that revokes the visitor cookie after success.
- Added production-aware CSP/HSTS headers and hardened Compose credentials and network exposure.
- Created the [threat model](security/threat-model.md), including trust boundaries, abuse cases, residual risks, and production prerequisites.
- Removed generated `.next`, pytest, mypy, and Ruff caches without deleting dependencies or session data.

### Verification

- Backend Ruff: passed after formatting.
- Backend mypy: passed for 57 source files.
- Backend pytest: 66 passed.
- Focused security coverage includes pre-execution tool denial, tool budget, instruction precedence, retrieval delimiting, recursive redaction, production secret validation, chunked-body limits, and origin rejection.
- Alembic upgrade and downgrade SQL for the meeting-retention migration: passed offline.
- Frontend Vitest: 34 passed in the preceding verification run.
- Frontend TypeScript and ESLint: passed in the preceding verification run.
- Frontend production build and browser re-verification after the CSP/privacy changes: pending.

### Not verified or blocked

- Docker Desktop remains unavailable, so Compose startup and private-network health checks are unverified.
- Real PostgreSQL/Qdrant integration tests for contention, retention, erasure, and cascades remain pending.
- The live Supabase migration still requires a privileged migration path.
- Live Azure, Graph, Qdrant Cloud, Power Automate, and email integrations remain unconfigured or unverified.
- Resend remains unconfigured.
- The previously exposed Supabase personal access token still requires revocation.
- CSP still uses `unsafe-inline` for Next.js/bootstrap and existing inline-style compatibility.

### Next

Complete Phase 11 with real-database integration tests, response/concurrency tests, a fresh frontend production build, and browser verification of the privacy controls.
