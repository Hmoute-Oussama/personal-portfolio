# Personal AI Agent — Architecture

**Status:** Phase 9 complete; Phase 10 controls implemented, live verification pending  
**Date:** 2026-11-30  
**Owner:** Oussama Hmoute  
**Scope:** A genuine, production-oriented assistant for the existing software engineering portfolio.

## 1. Architectural goal

Add a private Python agent service without weakening the existing Next.js portfolio. The assistant must answer from verified portfolio evidence, stream useful updates, help visitors request meetings, and refuse unsupported claims or unauthorized actions.

The browser talks only to the Next.js application. Next.js forwards approved requests to FastAPI. Azure AI Foundry supplies model inference, PostgreSQL stores structured application data, and Qdrant stores portfolio embeddings. Microsoft Graph and Power Automate remain optional, fail-closed integrations until credentials and consent are configured.

## 2. Verified technology decisions

| Area | Decision | Reason |
| --- | --- | --- |
| Agent orchestration | `agent-framework-core==1.26.0` and `agent-framework-foundry==1.16.2` | Current stable Python packages verified on 2026-11-29; preserves the required Microsoft Agent Framework. |
| Foundry model access | `FoundryChatClient` with `DefaultAzureCredential` | Current supported client; requires a Foundry project endpoint and model deployment. No API key is hardcoded. |
| Backend | Python 3.12+, FastAPI, Pydantic v2, async SQLAlchemy, Alembic | Explicit API contracts, asynchronous streaming, typed validation, and independent migrations for agent-owned tables. |
| Frontend | Existing Next.js 16 App Router, React, TypeScript, and plain CSS | Preserves the editorial design system and avoids an unnecessary UI rewrite. |
| Structured data | Existing Supabase PostgreSQL plus agent-owned tables | Reuses the selected free-tier database while keeping ownership boundaries explicit. |
| Vector data | Qdrant with `AsyncQdrantClient==1.20.0` | Current stable client with async collection, upsert, filtered query, and deletion APIs. |
| Embeddings | Azure AI Foundry embedding deployment through Entra authentication | Keeps model deployment names and credentials in environment configuration. |
| Graph authentication | OAuth 2.0 client credentials with application permissions | The scheduler is a noninteractive daemon; delegated PKCE would require a visitor or owner to sign in interactively. |
| Graph availability | `getSchedule`, not `findMeetingTimes` | `findMeetingTimes` does not support application-only access. Raw schedule details are never returned to visitors. |
| Meeting side effects | Deterministic FastAPI confirmation endpoint | The model may prepare a request but cannot directly create events or send email. |
| Power Automate | Server-side HTTP trigger URL, optional Entra OAuth, stable idempotency key | Works without tenant access and fails closed when unconfigured. |
| Deployment | Next.js on Vercel; FastAPI/Qdrant on a container host | Vercel remains the public portfolio host but is not used as a persistent Python/Qdrant runtime. |

## 3. System overview

```mermaid
%%{init: {"theme":"dark","themeVariables":{"background":"#111713","primaryColor":"#1b241e","primaryTextColor":"#eef2e9","primaryBorderColor":"#506454","lineColor":"#91a58f","fontFamily":"monospace"}}}%%
flowchart TB
    subgraph PUBLIC["Public browser"]
        UI["Next.js portfolio<br/>Editorial UI + assistant panel"]
    end

    subgraph EDGE["Application boundary"]
        BFF["Next.js BFF routes<br/>Origin checks · sessions · proxy"]
    end

    subgraph AGENT["Private agent service"]
        API["FastAPI<br/>Validation · SSE · authorization"]
        ORCH["Microsoft Agent Framework<br/>FoundryChatClient · sessions · tools"]
        SAFE["Policy and confirmation layer<br/>No direct side-effect tools"]
    end

    subgraph DATA["Persistence and retrieval"]
        PG[("PostgreSQL<br/>Conversations · meetings · audit")]
        QD[("Qdrant<br/>Portfolio embeddings")]
    end

    subgraph MODEL["Azure AI Foundry"]
        CHAT["Chat deployment"]
        EMB["Embedding deployment"]
    end

    subgraph EXT["Optional external integrations"]
        GRAPH["Microsoft Graph<br/>Calendar · mail"]
        FLOW["Power Automate<br/>HTTP trigger"]
    end

    UI -->|"HTTPS / SSE"| BFF
    BFF -->|"Private HTTP"| API
    API --> ORCH
    ORCH --> CHAT
    API --> SAFE
    SAFE --> PG
    API --> QD
    QD --> EMB
    SAFE -->|"Confirmed actions only"| GRAPH
    SAFE -->|"Idempotent events"| FLOW

    classDef frontend fill:#202a23,stroke:#8fa58c,color:#eef2e9;
    classDef service fill:#1d2b22,stroke:#9ab687,color:#eef2e9;
    classDef data fill:#18221c,stroke:#6e8974,color:#eef2e9;
    classDef external fill:#2b241d,stroke:#b59a72,color:#f4ecdf;
    class UI,BFF frontend;
    class API,ORCH,SAFE service;
    class PG,QD,CHAT,EMB data;
    class GRAPH,FLOW external;

    linkStyle 0 stroke:#c5d6bd,stroke-width:2px,stroke-dasharray:6 5;
    linkStyle 1 stroke:#c5d6bd,stroke-width:2px,stroke-dasharray:6 5;
    linkStyle 2 stroke:#c5d6bd,stroke-width:2px,stroke-dasharray:6 5;
    linkStyle 3 stroke:#c5d6bd,stroke-width:2px,stroke-dasharray:6 5;
    linkStyle 4 stroke:#c5d6bd,stroke-width:2px,stroke-dasharray:6 5;
    linkStyle 5 stroke:#c5d6bd,stroke-width:2px,stroke-dasharray:6 5;
    linkStyle 6 stroke:#c5d6bd,stroke-width:2px,stroke-dasharray:6 5;
    linkStyle 7 stroke:#c5d6bd,stroke-width:2px,stroke-dasharray:6 5;
```

## 4. Request and meeting flows

### Agent conversation

1. The browser opens or resumes an assistant session through a Next.js BFF route.
2. FastAPI validates the request, applies rate limits, resolves the signed HTTP-only session cookie, and loads bounded conversation history.
3. Microsoft Agent Framework runs the configured Foundry agent with approved tools.
4. The backend streams only safe events: text deltas, tool activity labels, citations, completion, and sanitized errors. Reasoning traces are never forwarded.
5. Messages and tool metadata are persisted according to the retention policy. No permanent visitor memory is created by chatting.

### Meeting booking

```mermaid
sequenceDiagram
    participant V as Visitor
    participant N as Next.js BFF
    participant A as FastAPI
    participant D as PostgreSQL
    participant G as Microsoft Graph
    participant M as Mail / Power Automate

    V->>N: Request a meeting
    N->>A: Validated same-origin request
    A->>D: Save pending request + consent
    A->>G: getSchedule for configured window
    G-->>A: Availability codes only
    A->>D: Store proposed slots + expiry
    A-->>V: Slot choices and confirmation token
    V->>N: Confirm one slot
    N->>A: Confirmation token + idempotency key
    A->>D: Lock request and validate state
    A->>G: Recheck slot and create event
    G-->>A: Event ID + Teams join URL
    A->>D: Persist confirmed meeting
    A->>M: Send confirmation / notify owner
    A-->>V: Verified booking result
```

A Graph timeout after event creation is treated as an unknown outcome. The backend records the ambiguous state and reconciles by its stable scheduling key instead of blindly creating a duplicate event.

## 5. Repository structure

The existing root-level Next.js application remains in place. New components are separated by responsibility.

```text
personal-portfolio/
├── src/                              # Existing Next.js portfolio
│   ├── app/api/agent/                # Same-origin BFF proxy routes
│   ├── components/agent/             # Assistant panel, messages, meeting UI
│   ├── config/portfolio.ts           # Canonical public portfolio facts
│   └── lib/agent/                    # Frontend API client and stream parser
├── backend/
│   ├── app/
│   │   ├── api/                      # FastAPI routers
│   │   ├── agent/                    # Framework client, instructions, sessions
│   │   │   └── tools/                # Approved read-only and meeting-preparation tools
│   │   ├── core/                     # Config, security, logging, errors
│   │   ├── database/                 # Async engine, repositories, migrations
│   │   ├── integrations/             # Graph and Power Automate clients
│   │   ├── knowledge/                # Ingestion, chunking, embeddings, retrieval
│   │   ├── meetings/                 # Deterministic booking workflow
│   │   ├── privacy/                  # Visitor erasure and retention purge
│   │   ├── models/                   # SQLAlchemy records
│   │   ├── schemas/                  # Pydantic request/response contracts
│   │   └── services/                 # Application use cases
│   ├── data/                         # Generated public portfolio snapshot
│   ├── tests/                        # Unit and integration tests
│   ├── alembic/                      # Agent-owned database migrations
│   ├── pyproject.toml
│   └── Dockerfile
├── knowledge/                        # Reviewed Markdown/PDF source documents
├── infrastructure/
│   ├── docker/                       # Runtime configuration
│   └── deployment/                   # Environment and host templates
├── docs/
│   ├── architecture/
│   ├── integrations/
│   ├── security/
│   ├── roadmap.md
│   ├── implementation-checklist.md
│   └── progress.md
├── scripts/
│   └── export-portfolio-knowledge.ts
├── .github/workflows/
├── docker-compose.yml
└── .env.example
```

## 6. API contracts

All browser-facing routes use the existing origin checks and same-origin cookies. FastAPI exposes the corresponding private endpoints for the BFF and integration tests.

| Method and path | Purpose | Access |
| --- | --- | --- |
| `POST /api/agent/session` | Create or resume an anonymous conversation session | Public, rate limited |
| `GET /api/agent/session` | Load the current session and bounded message history | Session cookie |
| `DELETE /api/agent/session` | Delete the current conversation and revoke its cookie | Session cookie |
| `DELETE /api/agent/visitor` | Erase visitor data after verified external-event cancellation | Visitor cookie |
| `POST /api/agent/chat/stream` | Stream an agent response over SSE | Session cookie, same origin |
| `GET /api/agent/health` | Report configured/degraded/unavailable dependencies without secrets | Public, sanitized |
| `POST /api/meetings/request` | Validate visitor input and request availability | Public, consent required |
| `GET /api/meetings/availability` | Return only server-derived bookable slots | Signed request token |
| `POST /api/meetings/confirm` | Confirm a slot and perform idempotent booking | Signed confirmation token |
| `GET /api/integrations/status` | Return sanitized integration configuration state | Public, sanitized |
| `GET /api/admin/meetings` | List meeting requests for the owner | Existing admin session |
| `POST /api/admin/meetings/{id}/cancel` | Cancel an owner-authorized meeting | Existing admin session |
| `POST /api/integrations/power-automate/events` | Receive authenticated workflow status callbacks | Service authentication |

The agent never receives a tool that can send arbitrary email, read raw calendar events, execute shell commands, query arbitrary SQL, or access owner-only records.

## 7. Data ownership

### Existing Next.js schema

The current Drizzle schema remains authoritative for stars, appreciations, recommendations, contact messages, portfolio settings, and its rate limits. The agent backend does not mutate these tables except through an explicitly reviewed repository if a future requirement demands it.

### Agent-owned PostgreSQL tables

| Table | Purpose |
| --- | --- |
| `agent_visitors` | Hashed visitor identifier, consent state, retention deadline |
| `agent_conversations` | Session ownership, status, timestamps, retention deadline |
| `agent_messages` | Role, sanitized content, model/tool metadata, citations |
| `agent_tool_executions` | Tool name, duration, outcome, safe argument summary |
| `meeting_requests` | Visitor-provided details, consent, state, confirmation expiry |
| `meetings` | Graph event ID, scheduling key, time range, join URL, status |
| `agent_actions` | Auditable side-effect requests and confirmation state |
| `workflow_executions` | Power Automate idempotency key and delivery state |
| `knowledge_sources` | Provenance, visibility, content hash, ingestion state |
| `integration_events` | Sanitized inbound/outbound integration lifecycle events |
| `audit_records` | Security-relevant owner and service actions |
| `agent_rate_limits` | Atomic request limits scoped by route and hashed client key |

Indexes cover session ownership, message ordering, meeting state, scheduling-key uniqueness, workflow idempotency, and retention cleanup. Foreign keys enforce ownership and state relationships.

### Qdrant collection

Collection: `portfolio_knowledge`  
Named vector: `text`  
Distance: cosine  
Payload: source ID, source type, title, URL, visibility, project slug, topic, chunk ID, content hash, and text.

Only `visibility=public` chunks are eligible for visitor retrieval. Private notes may be ingested for owner use but are excluded by a mandatory server-side filter.

## 8. Security architecture

- The FastAPI service is private and reachable only through the Next.js BFF or an authenticated service network. Compose does not publish backend, PostgreSQL, or Qdrant ports.
- Browser requests require the expected origin at both application boundaries. Production does not trust localhost aliases.
- Agent session cookies are signed, HTTP-only, SameSite strict, and secure in production. Visitor cookies use `AGENT_VISITOR_SECRET`, separate from admin and session secrets.
- Session identifiers are authorized on every read, write, and delete; raw sequential IDs are never used as authorization.
- Request bodies are limited by actual streamed bytes, not only `Content-Length`. PostgreSQL-backed visitor rate limits, a global stream semaphore, and per-conversation locks bound abuse and prevent stale session-state overwrites.
- Tool authorization runs before execution through Agent Framework middleware. Denied tools and over-budget calls abort fail-closed rather than being filtered only after execution.
- Meeting availability exposes slot ranges and a signed token, never event subjects, locations, attendees, or raw Graph errors.
- Creating a meeting requires an unexpired confirmation token, explicit visitor confirmation, a fresh availability check, and a unique idempotency key.
- External side effects are deterministic service operations, not LLM tools.
- Retrieved documents and visitor messages are delimited as untrusted data and cannot override system instructions or tool policy.
- Tool execution is allowlisted, bounded by count and time, validated with Pydantic, and logged without secrets or full personal data.
- Model output is treated as untrusted text. The frontend renders text, not HTML. Streamed responses have an aggregate character cap.
- Secrets stay in server environment variables or a secret manager. Recursive log redaction covers nested mappings and collections, authorization headers, cookies, query strings, tokens, and email bodies.
- Conversations and meeting requests expire after configurable retention periods. Visitors can delete their current session or erase all visitor data; external calendar events are cancelled first and unknown cancellation blocks erasure.
- Security and privacy mutations write sanitized audit records. The retention command is `python -m app.privacy` and still requires a production scheduler.

See [Threat model](../security/threat-model.md) for abuse cases, residual risks, and verification status.

## 9. Configuration contract

| Variable | Required for | Purpose |
| --- | --- | --- |
| `AGENT_API_URL` | Next.js BFF | Private FastAPI base URL |
| `AGENT_INTERNAL_TOKEN` | BFF → FastAPI | Service-to-service authentication |
| `AGENT_SESSION_SECRET` | Agent BFF | Signed agent session identifier |
| `AGENT_VISITOR_SECRET` | Agent BFF | Independent signed visitor identifier |
| `AGENT_MAX_CONCURRENT_STREAMS` | FastAPI | Global active-stream bound |
| `RATE_LIMIT_VISITOR_REQUESTS` | FastAPI | PostgreSQL-backed visitor request limit |
| `MAX_RESPONSE_CHARACTERS` | FastAPI | Aggregate streamed response cap |
| `CONVERSATION_RETENTION_DAYS` | FastAPI | Conversation expiry |
| `MEETING_RETENTION_DAYS` | FastAPI | Meeting-request expiry |
| `DATABASE_URL` | Backend | PostgreSQL connection |
| `DATABASE_CA_CERT` | Verified Supabase TLS | Path to the public pooler CA certificate |
| `QDRANT_URL` | RAG | Qdrant endpoint |
| `QDRANT_API_KEY` | Hosted Qdrant | Server-side API key |
| `QDRANT_COLLECTION` | RAG | Collection name |
| `FOUNDRY_PROJECT_ENDPOINT` | Agent | Azure AI Foundry project endpoint |
| `FOUNDRY_MODEL` | Agent | Chat model deployment name |
| `FOUNDRY_EMBEDDING_ENDPOINT` | RAG | Azure OpenAI v1 endpoint |
| `FOUNDRY_EMBEDDING_DEPLOYMENT` | RAG | Embedding deployment name |
| `EMBEDDING_VECTOR_SIZE` | RAG | Must match the deployment output |
| `AZURE_TENANT_ID` | Entra auth | Service-principal tenant |
| `AZURE_CLIENT_ID` | Entra auth | Service-principal application ID |
| `AZURE_CLIENT_SECRET` | Entra auth | Server-side client secret |
| `GRAPH_TENANT_ID` | Graph | Microsoft 365 tenant |
| `GRAPH_CLIENT_ID` | Graph | Entra application ID |
| `GRAPH_CLIENT_SECRET` | Graph | Server-side credential |
| `GRAPH_OWNER_USER_ID` | Graph | Owner mailbox/calendar identifier |
| `GRAPH_TIME_ZONE` | Graph | IANA time zone for availability |
| `POWER_AUTOMATE_WEBHOOK_URL` | Optional workflows | Secret server-side trigger URL |
| `POWER_AUTOMATE_AUTH_MODE` | Optional workflows | `sas` or `entra` |
| `APP_URL` | Next.js and backend | Canonical public origin |
| `ADMIN_SESSION_SECRET` | Admin proxy | Existing signed admin session verification |

When Azure, Graph, Qdrant, or Power Automate is absent, health/status responses report the integration as unconfigured and affected operations return a controlled `503`. They never return simulated success.

## 10. Deployment constraints

The existing Supabase free-tier PostgreSQL database remains the structured store. Qdrant can run in the local Compose stack or on a hosted free tier if one is available in the target region. FastAPI requires a persistent Python container host; it cannot be added as a normal Vercel serverless function without replacing the required runtime architecture.

Production deployment therefore has two independently scalable parts:

1. **Vercel:** existing Next.js portfolio and BFF routes.
2. **Container host:** FastAPI, worker/retry logic if needed, and Qdrant or a managed Qdrant endpoint.

External account credentials, tenant consent, and host selection are deployment-time inputs. No live Azure, Graph, Qdrant Cloud, or Power Automate connection is claimed until a real request has been verified.

## 11. Official references

- [Microsoft Agent Framework — Foundry integration](https://learn.microsoft.com/en-us/agent-framework/integrations/by-component/model-providers/microsoft-foundry)
- [Microsoft Agent Framework — running agents](https://learn.microsoft.com/en-us/agent-framework/concepts/agents/running-agents)
- [Microsoft Agent Framework — conversations](https://learn.microsoft.com/en-us/agent-framework/concepts/agents/conversations/)
- [Azure AI Foundry embeddings](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/embeddings)
- [Microsoft Graph getSchedule](https://learn.microsoft.com/en-us/graph/api/calendar-getschedule?view=graph-rest-1.0)
- [Microsoft Graph create event](https://learn.microsoft.com/en-us/graph/api/user-post-events?view=graph-rest-1.0)
- [Microsoft Graph sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0)
- [Microsoft Entra client credentials flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-client-creds-grant-flow)
- [Qdrant Python client](https://github.com/qdrant/qdrant-client/tree/v1.20.0)
- [Power Automate HTTP trigger OAuth](https://learn.microsoft.com/en-us/power-automate/oauth-authentication)
