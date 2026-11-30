# Personal AI Agent — Implementation Roadmap

**Baseline:** 2026-11-29  
**Architecture:** [Phase 1 architecture](architecture/overview.md)

Each phase has an explicit exit gate. A phase is not complete because files exist; it is complete when its local verification passes and any unavailable external dependency is reported honestly.

## Phase 1 — Architecture

- Inspect the existing portfolio and environment.
- Verify current Microsoft Agent Framework, Azure AI Foundry, Graph, Qdrant, and Power Automate APIs.
- Define component boundaries, API contracts, data ownership, security invariants, and deployment constraints.
- Produce the architecture document, diagram, repository structure, roadmap, checklist, and progress log.

**Exit gate:** architecture reviewed against current official APIs and existing repository evidence.

## Phase 2 — Foundation

- Add the FastAPI application, settings, structured logging, error handling, and health endpoints.
- Add async PostgreSQL access and agent-owned Alembic migrations.
- Add Qdrant and backend services to Docker Compose.
- Add safe environment templates and container definitions.
- Verify frontend, backend, PostgreSQL, and Qdrant startup together.

**Exit gate:** `docker compose` health checks pass; backend tests and frontend regression tests pass.

## Phase 3 — Agent core

- Install the verified Agent Framework packages.
- Configure `FoundryChatClient` through environment-based Entra authentication.
- Add agent instructions, session persistence, bounded history, streaming, tool registration, and sanitized errors.
- Verify with unit tests and a live Azure run when credentials exist.

**Exit gate:** deterministic fake-client tests pass; live model status is explicitly configured or unconfigured.

## Phase 4 — Portfolio knowledge and RAG

- Export canonical portfolio data from TypeScript into a generated JSON knowledge source.
- Ingest reviewed Markdown, text, JSON, PDF, and optional GitHub README sources.
- Clean, chunk, embed, upsert, filter, retrieve, and cite evidence.
- Add source provenance, visibility filtering, reindexing, and retrieval evaluation fixtures.

**Exit gate:** retrieval tests prove public filtering, provenance, deterministic chunk IDs, and citation generation.

## Phase 5 — Portfolio tools

- Implement profile, education, certification, skills, project, GitHub, and knowledge-search tools.
- Add strict schemas, allowlists, timeouts, logging, and safe error messages.
- Ensure unsupported questions produce a limitation instead of fabricated facts.

**Exit gate:** tool unit tests and hallucination-resistance evaluation cases pass.

## Phase 6 — Meeting scheduling

- Implement visitor information collection and validation.
- Persist consent and pending requests.
- Retrieve Graph availability, derive bookable slots, and return a signed confirmation token.
- Require explicit confirmation, recheck availability, create the event idempotently, and persist the result.
- Send confirmation and owner notification only after verified booking.

**Exit gate:** mocked Graph workflow tests cover success, conflict, timeout, duplicate submission, and cancellation.

## Phase 7 — Microsoft Graph

- Document Entra application registration, application permissions, admin consent, and RBAC options.
- Implement client-credentials token acquisition, safe caching, calendar operations, and mail sending.
- Expose only free/busy-derived slots and never private event details.
- Verify against mocks locally and the real tenant when authorized.

**Exit gate:** Graph unit/integration tests pass; real-tenant status remains unverified until consent and credentials exist.

## Phase 8 — Power Automate

- Add a dedicated server-side webhook client.
- Support SAS or Entra authentication, stable idempotency keys, timeouts, bounded retries, and execution tracking.
- Document flow creation and callback status reporting.
- Keep portfolio and meeting booking functional when the integration is unavailable.

**Exit gate:** mocked success, timeout, duplicate, and unconfigured tests pass.

## Phase 9 — Frontend agent experience

- Add a compact assistant entry point and responsive panel.
- Implement session restoration, streaming text, safe tool activity, citations, errors, and deletion controls.
- Add meeting slot selection, consent, summary, confirmation, and booking status.
- Match the existing editorial design and reduced-motion behavior.

**Exit gate:** desktop/mobile browser checks, keyboard checks, and frontend tests pass.

## Phase 10 — Security and privacy

- Complete a threat model and verify prompt-injection, indirect-injection, tool-abuse, and cross-session controls.
- Add request limits, retention cleanup, audit logging, secret redaction, and owner authorization.
- Test unauthorized calendar access, confirmation replay, forged origins, and oversized input.

**Exit gate:** security test suite passes with no unresolved high-severity findings.

## Phase 11 — Testing and evaluation

- Run backend unit and integration tests, frontend tests, retrieval evaluation, and end-to-end workflow tests.
- Exercise external-service failure scenarios with mocks.
- Run live AI evaluations only when Azure credentials are configured.

**Exit gate:** all required local checks pass; skipped live checks are listed explicitly.

## Phase 12 — DevOps and deployment

- Add GitHub Actions for linting, type checking, tests, builds, dependency checks, and Docker validation.
- Add structured monitoring and sanitized health/metrics output.
- Document separate Vercel and backend-container deployment.
- Deploy only when the required hosting account and secrets are available.

**Exit gate:** CI configuration validates locally and deployment status is reported accurately.

## Phase 13 — Final refinement

- Review architecture, code quality, UI, accessibility, security, performance, and documentation.
- Remove unused complexity and stale claims.
- Verify the complete local stack and any available production services.
- Publish a final capability matrix distinguishing implemented, configured, and live-verified behavior.

**Exit gate:** final verification report is complete and no feature is represented as live without evidence.
