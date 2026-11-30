export type Citation = {
  label: string;
  title: string;
  url: string | null;
  source_key: string;
  chunk_index: number;
};

export type ConversationMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
  created_at: string;
};

export type Conversation = {
  id: string;
  status: string;
  created_at: string;
  expires_at: string;
  messages: ConversationMessage[];
};

export type ToolActivity = {
  id: string;
  name: string;
  status: "running" | "succeeded" | "failed" | "denied";
};

export type AgentStreamEvent =
  | { type: "message_delta"; text: string }
  | { type: "message_end"; finish_reason: string | null; citations: Citation[] }
  | { type: "tool_start"; tool_call_id: string | null; name: string }
  | { type: "tool_end"; tool_call_id: string | null; status: "succeeded" | "failed" }
  | { type: "tool_denied"; tool_call_id: string | null; name: string; reason: string }
  | { type: "error"; code: string; message: string; request_id: string };

export type MeetingSlot = {
  slot_id: string;
  start_at: string;
  end_at: string;
  time_zone: string;
  label: string;
};

export type MeetingRequestResponse = {
  request_id: string;
  status: string;
  confirmation_token: string;
  confirmation_expires_at: string;
  slots: MeetingSlot[];
};

export type MeetingAvailabilityResponse = Omit<MeetingRequestResponse, "status">;

export type MeetingConfirmationResponse = {
  meeting_id: string;
  status: "confirmed";
  start_at: string;
  end_at: string;
  time_zone: string;
  join_url: string | null;
  notifications: Record<string, string>;
};

export type MeetingUnknownResponse = {
  status: "unknown";
  message: string;
  idempotency_key: string;
};

export type MeetingCancellationResponse = {
  meeting_id: string;
  status: "cancelled" | "unknown";
  message: string;
};

export type IntegrationStatus = {
  agent: { configured: boolean };
  microsoft_graph: { configured: boolean };
};
