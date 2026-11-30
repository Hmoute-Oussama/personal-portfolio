-- ============================================================
-- Portfolio Agent Database Migration
-- Run this in: Supabase Dashboard → SQL Editor → New query
-- ============================================================

-- Grant the app user permission to create tables
GRANT CREATE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO postgres;

-- Agent visitors
CREATE TABLE IF NOT EXISTS agent_visitors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    visitor_hash VARCHAR(64) NOT NULL UNIQUE,
    consent_at TIMESTAMPTZ,
    retention_expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Agent conversations
CREATE TABLE IF NOT EXISTS agent_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    visitor_id UUID NOT NULL REFERENCES agent_visitors(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    session_state JSONB,
    CONSTRAINT ck_agent_conversations_status CHECK (status IN ('active', 'deleted'))
);
CREATE INDEX IF NOT EXISTS agent_conversations_visitor_idx ON agent_conversations(visitor_id, created_at);
CREATE INDEX IF NOT EXISTS agent_conversations_expiry_idx ON agent_conversations(expires_at);

-- Agent messages
CREATE TABLE IF NOT EXISTS agent_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES agent_conversations(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    citations JSONB NOT NULL DEFAULT '[]',
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_agent_messages_role CHECK (role IN ('user', 'assistant'))
);
CREATE INDEX IF NOT EXISTS agent_messages_conversation_idx ON agent_messages(conversation_id, created_at);

-- Meeting requests
CREATE TABLE IF NOT EXISTS meeting_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    visitor_id UUID NOT NULL REFERENCES agent_visitors(id) ON DELETE CASCADE,
    conversation_id UUID REFERENCES agent_conversations(id) ON DELETE SET NULL,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(254) NOT NULL,
    organization VARCHAR(160),
    purpose TEXT NOT NULL,
    meeting_type VARCHAR(80) NOT NULL,
    preferred_windows JSONB NOT NULL,
    proposed_slots JSONB NOT NULL DEFAULT '[]',
    time_zone VARCHAR(64) NOT NULL,
    duration_minutes INTEGER NOT NULL,
    additional_info TEXT,
    consent_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(40) NOT NULL,
    confirmation_token_hash VARCHAR(64),
    confirmation_expires_at TIMESTAMPTZ,
    scheduling_key VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_meeting_requests_status CHECK (
        status IN ('pending','awaiting_confirmation','confirmed','failed','cancelled','expired')
    ),
    CONSTRAINT ck_meeting_requests_duration CHECK (duration_minutes BETWEEN 15 AND 120)
);
CREATE INDEX IF NOT EXISTS meeting_requests_status_idx ON meeting_requests(status, created_at);
CREATE INDEX IF NOT EXISTS meeting_requests_visitor_idx ON meeting_requests(visitor_id, created_at);

-- Confirmed meetings
CREATE TABLE IF NOT EXISTS meetings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meeting_request_id UUID NOT NULL UNIQUE REFERENCES meeting_requests(id) ON DELETE CASCADE,
    graph_event_id VARCHAR(255) UNIQUE,
    scheduling_key VARCHAR(64) NOT NULL UNIQUE,
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    time_zone VARCHAR(64) NOT NULL,
    join_url TEXT,
    status VARCHAR(20) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_meetings_status CHECK (status IN ('confirmed','cancelled','unknown'))
);
CREATE INDEX IF NOT EXISTS meetings_start_idx ON meetings(start_at);

-- Agent tool executions
CREATE TABLE IF NOT EXISTS agent_tool_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES agent_conversations(id) ON DELETE CASCADE,
    message_id UUID REFERENCES agent_messages(id) ON DELETE SET NULL,
    tool_name VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL,
    duration_ms INTEGER NOT NULL,
    safe_arguments JSONB NOT NULL DEFAULT '{}',
    error_code VARCHAR(100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_agent_tool_executions_status CHECK (
        status IN ('started','succeeded','failed','denied')
    )
);
CREATE INDEX IF NOT EXISTS agent_tool_executions_conversation_idx ON agent_tool_executions(conversation_id, created_at);

-- Agent actions (booking idempotency)
CREATE TABLE IF NOT EXISTS agent_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID REFERENCES agent_conversations(id) ON DELETE CASCADE,
    meeting_request_id UUID REFERENCES meeting_requests(id) ON DELETE SET NULL,
    action_type VARCHAR(80) NOT NULL,
    status VARCHAR(30) NOT NULL,
    confirmation_token_hash VARCHAR(64),
    idempotency_key VARCHAR(64) UNIQUE,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_agent_actions_status CHECK (
        status IN ('prepared','confirmed','denied','failed','unknown')
    )
);
CREATE INDEX IF NOT EXISTS agent_actions_conversation_idx ON agent_actions(conversation_id, created_at);

-- Workflow executions
CREATE TABLE IF NOT EXISTS workflow_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_name VARCHAR(100) NOT NULL,
    idempotency_key VARCHAR(64) NOT NULL UNIQUE,
    status VARCHAR(30) NOT NULL,
    response_code INTEGER,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_workflow_executions_status CHECK (
        status IN ('pending','accepted','failed','unknown')
    )
);
CREATE INDEX IF NOT EXISTS workflow_executions_status_idx ON workflow_executions(status, created_at);

-- Knowledge sources
CREATE TABLE IF NOT EXISTS knowledge_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_key VARCHAR(255) NOT NULL UNIQUE,
    source_type VARCHAR(40) NOT NULL,
    title VARCHAR(255) NOT NULL,
    url TEXT,
    visibility VARCHAR(20) NOT NULL,
    content_hash VARCHAR(64) NOT NULL,
    status VARCHAR(30) NOT NULL,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_knowledge_sources_visibility CHECK (visibility IN ('public','private')),
    CONSTRAINT ck_knowledge_sources_status CHECK (status IN ('pending','ingested','failed'))
);
CREATE INDEX IF NOT EXISTS knowledge_sources_visibility_idx ON knowledge_sources(visibility, source_type);

-- Integration events
CREATE TABLE IF NOT EXISTS integration_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    integration VARCHAR(40) NOT NULL,
    event_type VARCHAR(80) NOT NULL,
    status VARCHAR(30) NOT NULL,
    reference_id VARCHAR(255),
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS integration_events_lookup_idx ON integration_events(integration, created_at);

-- Audit records
CREATE TABLE IF NOT EXISTS audit_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_type VARCHAR(20) NOT NULL,
    actor_hash VARCHAR(64) NOT NULL,
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id VARCHAR(255),
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_audit_records_actor_type CHECK (actor_type IN ('visitor','admin','service'))
);
CREATE INDEX IF NOT EXISTS audit_records_actor_idx ON audit_records(actor_hash, created_at);
CREATE INDEX IF NOT EXISTS audit_records_resource_idx ON audit_records(resource_type, resource_id);

-- Agent rate limits
CREATE TABLE IF NOT EXISTS agent_rate_limits (
    key VARCHAR(255) PRIMARY KEY,
    window_start TIMESTAMPTZ NOT NULL,
    count INTEGER NOT NULL,
    CONSTRAINT uq_agent_rate_limits_key_window UNIQUE (key, window_start)
);

-- Grant the app user access to all created tables
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO portfolio_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO portfolio_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO portfolio_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO portfolio_app;
