# Personal AI Agent — Implementation Checklist

Updated: 2026-11-30

## Phase 1 — Architecture

- [x] Inspect existing repository and development environment.
- [x] Verify current Microsoft Agent Framework Python packages and APIs.
- [x] Verify Azure AI Foundry chat and embedding access patterns.
- [x] Verify Microsoft Graph calendar, event, mail, and Entra permission APIs.
- [x] Verify Qdrant async client APIs.
- [x] Verify Power Automate HTTP trigger security and limits.
- [x] Define component boundaries and communication flows.
- [x] Define API contracts and database ownership.
- [x] Define security and privacy invariants.
- [x] Create architecture diagram and repository structure.
- [x] Create roadmap, checklist, and progress log.

## Phase 2 — Foundation

- [x] Add FastAPI application factory, settings, logging, and error handlers.
- [x] Add PostgreSQL async engine and Supabase TLS handling.
- [x] Add Alembic migration for agent-owned tables and indexes.
- [x] Add Qdrant client and collection initialization.
- [x] Add backend, frontend, PostgreSQL, and Qdrant to Docker Compose.
- [x] Add Dockerfiles and safe environment templates.
- [ ] Verify all local health checks and regression tests.

## Phase 3 — Agent core

- [x] Pin verified Agent Framework and Foundry dependencies.
- [x] Configure Entra-authenticated `FoundryChatClient`.
- [x] Add configurable system instructions and tool policy.
- [x] Implement persistent sessions and bounded history.
- [x] Implement SSE streaming with safe event filtering.
- [x] Implement model/tool timeouts and sanitized failures.
- [x] Add deterministic fake-client tests.
- [ ] Perform live Azure verification when credentials exist.

## Phase 4 — Knowledge and RAG

- [x] Export canonical portfolio facts to a generated knowledge snapshot.
- [x] Implement Markdown, text, JSON, PDF, and optional GitHub ingestion.
- [x] Implement cleaning, metadata extraction, chunking, and stable IDs.
- [x] Implement Azure embeddings and Qdrant upsert.
- [x] Implement public-only filtered retrieval and citations.
- [x] Implement reindex and source-management commands.
- [x] Add retrieval evaluation fixtures and tests.

## Phase 5 — Portfolio tools

- [x] Implement profile, education, certification, and skills tools.
- [x] Implement project list/detail and GitHub information tools.
- [x] Implement portfolio knowledge-search tool.
- [x] Add schemas, validation, authorization, timeouts, and safe logging.
- [x] Test hallucination resistance and unsupported-question behavior.

## Phase 6 — Meeting scheduling

- [x] Implement meeting request schema and consent capture.
- [x] Persist pending requests and retention deadlines.
- [x] Implement availability retrieval and bookable-slot derivation.
- [x] Issue signed, expiring confirmation tokens.
- [x] Require explicit confirmation and recheck availability.
- [x] Implement idempotent Graph event creation and persistence.
- [x] Implement confirmation email and owner notification.
- [x] Implement cancellation and ambiguous-outcome reconciliation.
- [x] Test success, conflict, timeout, duplicate, and cancellation paths.

## Phase 7 — Microsoft Graph

- [x] Implement Entra client-credentials token provider and cache.
- [x] Implement `getSchedule` adapter with privacy filtering.
- [x] Implement event create/get/update/cancel adapters.
- [x] Implement app-only `sendMail` adapter.
- [x] Document permissions, consent, RBAC, and Teams prerequisites.
- [x] Test with mocks.
- [ ] Verify tenant access when authorized.

## Phase 8 — Power Automate

- [x] Implement authenticated HTTP trigger client.
- [x] Add idempotency keys, timeouts, and bounded retries.
- [x] Persist workflow execution and callback status.
- [x] Add unconfigured/degraded behavior.
- [x] Document flow setup and status callback contract.
- [x] Test success, timeout, duplicate, and unavailable paths.

## Phase 9 — Frontend

- [x] Add global assistant entry point and responsive panel.
- [x] Implement session restore, streaming messages, and deletion.
- [x] Display safe tool activity and source citations.
- [x] Add loading, empty, error, and reduced-motion states.
- [x] Add meeting form, slot selection, consent, summary, and confirmation.
- [x] Verify desktop/mobile browser behavior and keyboard accessibility.

## Phase 10 — Security and privacy

- [x] Complete threat model and document residual risks.
- [x] Add deterministic prompt and indirect prompt injection resistance tests.
- [x] Test cross-session access and confirmation replay with mocks.
- [x] Enforce tool authorization before execution and test side-effect denial.
- [x] Add retention cleanup and visitor deletion controls.
- [x] Add audit logging and recursive secret redaction.
- [x] Add actual-byte request size, database rate, stream concurrency, response size, and conversation-lock controls.
- [x] Separate visitor signing secrets and harden deployment headers/configuration.
- [x] Document remaining security findings and live verification requirements.
- [ ] Verify retention, erasure, cascades, and contention against real PostgreSQL.
- [ ] Replace CSP `unsafe-inline` with nonce/hash-based policy after Next.js compatibility verification.

## Phase 11 — Testing and evaluation

- [x] Backend unit tests.
- [ ] PostgreSQL/Qdrant integration tests.
- [x] Agent orchestration and streaming tests.
- [ ] Retrieval and hallucination evaluation.
- [x] Meeting workflow end-to-end tests with mocked Graph and providers.
- [x] Frontend unit/component tests.
- [x] Browser end-to-end checks with mocked API boundaries.
- [ ] Live Azure evaluation when credentials exist.

## Phase 12 — DevOps

- [ ] Add Python lint/type/test jobs.
- [ ] Add frontend lint/type/test/build jobs.
- [ ] Add Docker build validation and dependency checks.
- [ ] Add structured monitoring and sanitized metrics.
- [ ] Document Vercel plus container-host deployment.
- [ ] Deploy when hosting credentials are available.

## Phase 13 — Final refinement

- [ ] Review architecture and remove unnecessary complexity.
- [ ] Review code quality, accessibility, UI, security, and performance.
- [ ] Verify complete local stack.
- [ ] Verify available external integrations.
- [ ] Publish capability matrix and final verification report.
