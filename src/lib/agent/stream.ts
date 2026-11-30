import type { AgentStreamEvent, Citation } from "./types";

const TOOL_LABELS: Record<string, string> = {
  get_portfolio_profile: "Checking the canonical profile",
  get_portfolio_education: "Checking education records",
  get_portfolio_experience: "Checking experience records",
  get_portfolio_certifications: "Checking certification records",
  get_portfolio_skills: "Checking the technical toolkit",
  list_portfolio_projects: "Reviewing selected projects",
  get_portfolio_project: "Opening a project case study",
  get_portfolio_github_repository: "Checking public GitHub metadata",
  search_portfolio_knowledge: "Searching the portfolio knowledge base",
};

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown, maxLength = 4_000) {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

function safeUrl(value: unknown) {
  const candidate = text(value, 2_048);
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function citation(value: unknown): Citation | null {
  const item = record(value);
  if (!item) return null;
  const label = text(item.label, 20);
  const title = text(item.title, 300);
  const sourceKey = text(item.source_key, 300);
  const chunkIndex = item.chunk_index;
  if (!/^K[1-9][0-9]*$/.test(label) || !title || !sourceKey) return null;
  if (typeof chunkIndex !== "number" || !Number.isInteger(chunkIndex) || chunkIndex < 0) return null;
  return {
    label,
    title,
    source_key: sourceKey,
    chunk_index: chunkIndex,
    url: safeUrl(item.url),
  };
}

function parseEvent(eventName: string, rawData: string): AgentStreamEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return null;
  }
  const data = record(parsed);
  if (!data) return null;
  const callId = typeof data.tool_call_id === "string" ? data.tool_call_id : null;
  switch (eventName) {
    case "message_delta":
      return { type: "message_delta", text: text(data.text, 20_000) };
    case "message_end":
      return {
        type: "message_end",
        finish_reason: typeof data.finish_reason === "string" ? data.finish_reason : null,
        citations: Array.isArray(data.citations)
          ? data.citations.map(citation).filter((item): item is Citation => item !== null)
          : [],
      };
    case "tool_start":
      return { type: "tool_start", tool_call_id: callId, name: text(data.name, 100) };
    case "tool_end":
      return {
        type: "tool_end",
        tool_call_id: callId,
        status: data.status === "failed" ? "failed" : "succeeded",
      };
    case "tool_denied":
      return {
        type: "tool_denied",
        tool_call_id: callId,
        name: text(data.name, 100),
        reason: text(data.reason, 100),
      };
    case "error":
      return {
        type: "error",
        code: text(data.code, 100),
        message: text(data.message, 500),
        request_id: text(data.request_id, 100),
      };
    default:
      return null;
  }
}

function parseBlock(block: string): AgentStreamEvent | null {
  let eventName = "message";
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) eventName = line.slice(6).trim();
    if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
  }
  if (!dataLines.length) return null;
  return parseEvent(eventName, dataLines.join("\n"));
}

export function createSseParser() {
  let buffer = "";
  return {
    push(chunk: string): AgentStreamEvent[] {
      buffer = (buffer + chunk).replace(/\r\n/g, "\n");
      const events: AgentStreamEvent[] = [];
      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = parseBlock(block);
        if (event) events.push(event);
        boundary = buffer.indexOf("\n\n");
      }
      return events;
    },
    finish(): AgentStreamEvent[] {
      buffer = buffer.replace(/\r\n/g, "\n");
      const events: AgentStreamEvent[] = [];
      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = parseBlock(block);
        if (event) events.push(event);
        boundary = buffer.indexOf("\n\n");
      }
      if (buffer.trim()) {
        const event = parseBlock(buffer);
        if (event) events.push(event);
      }
      buffer = "";
      return events;
    },
  };
}

export function toolLabel(name: string) {
  return TOOL_LABELS[name] || "Consulting portfolio records";
}
