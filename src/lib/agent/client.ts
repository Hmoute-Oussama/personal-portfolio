import type {
  Conversation,
  IntegrationStatus,
  MeetingAvailabilityResponse,
  MeetingCancellationResponse,
  MeetingConfirmationResponse,
  MeetingRequestResponse,
  MeetingUnknownResponse,
} from "./types";

export class AgentRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readError(response: Response, fallback: string) {
  try {
    const body = await response.json() as {
      error?: string | { message?: string; code?: string };
    };
    if (typeof body.error === "string") return body.error;
    if (body.error?.message) return body.error.message;
  } catch {
    return fallback;
  }
  return fallback;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    throw new AgentRequestError(response.status, await readError(response, "The request could not be completed."));
  }
  return await response.json() as T;
}

export function getAgentStatus() {
  return requestJson<IntegrationStatus>("/api/agent/health");
}

export function createConversation() {
  return requestJson<Omit<Conversation, "messages">>("/api/agent/session", {
    method: "POST",
    body: JSON.stringify({ consent: true }),
  });
}

export function loadConversation(sessionId: string) {
  return requestJson<Conversation>(`/api/agent/session/${sessionId}`);
}

export function deleteConversation(sessionId: string) {
  return fetch(`/api/agent/session/${sessionId}`, {
    method: "DELETE",
    cache: "no-store",
    credentials: "same-origin",
  });
}

export function eraseVisitorData() {
  return fetch("/api/agent/visitor", {
    method: "DELETE",
    cache: "no-store",
    credentials: "same-origin",
  });
}

export function streamMessage(sessionId: string, content: string, signal: AbortSignal) {
  return fetch(`/api/agent/session/${sessionId}/messages`, {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
}

export function requestMeeting(payload: unknown, idempotencyKey: string) {
  return requestJson<MeetingRequestResponse>("/api/meetings/request", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(payload),
  });
}

export function refreshMeetingAvailability(confirmationToken: string) {
  return requestJson<MeetingAvailabilityResponse>("/api/meetings/availability", {
    headers: { "X-Meeting-Confirmation": confirmationToken },
  });
}

export function confirmMeeting(payload: unknown) {
  return requestJson<MeetingConfirmationResponse | MeetingUnknownResponse>("/api/meetings/confirm", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function cancelMeeting(meetingId: string, reason: string) {
  return requestJson<MeetingCancellationResponse>(
    `/api/meetings/${meetingId}/cancel`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}
