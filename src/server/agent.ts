import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { portfolio } from "@/config/portfolio";
import { signValue, verifyValue } from "./signing";

// ---------------------------------------------------------------------------
// Visitor cookie helpers (unchanged from previous proxy design)
// ---------------------------------------------------------------------------

const AGENT_VISITOR_COOKIE = "agent_visitor";
const AGENT_VISITOR_SECRET = "AGENT_VISITOR_SECRET";
const AGENT_VISITOR_MAX_AGE = 60 * 60 * 24 * 365;

export class AgentProxyError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getVisitorKey(request: Request): string {
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${AGENT_VISITOR_COOKIE}=`));

  let secret: string | undefined;
  try {
    secret = process.env[AGENT_VISITOR_SECRET];
  } catch {
    /* ignore */
  }

  // If the secret is not set we still allow usage — just use a session-local
  // anonymous key derived from a random value so the app doesn't crash.
  const existing =
    secret && secret.length >= 32
      ? verifyValue(cookie?.slice(AGENT_VISITOR_COOKIE.length + 1), AGENT_VISITOR_SECRET)
      : null;

  const id = existing || randomUUID();
  return createHash("sha256").update(id).digest("hex");
}

export function buildVisitorCookieHeader(
  token: string,
  signed: string,
): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${AGENT_VISITOR_COOKIE}=${signed}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${AGENT_VISITOR_MAX_AGE}${secure}`;
}

export function maybeSignNewVisitor(request: Request): {
  key: string;
  cookieHeader: string | null;
} {
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${AGENT_VISITOR_COOKIE}=`));

  let secret: string | undefined;
  try {
    secret = process.env[AGENT_VISITOR_SECRET];
  } catch {
    /* ignore */
  }

  const existing =
    secret && secret.length >= 32
      ? verifyValue(cookie?.slice(AGENT_VISITOR_COOKIE.length + 1), AGENT_VISITOR_SECRET)
      : null;

  const id = existing || randomUUID();
  const key = createHash("sha256").update(id).digest("hex");

  if (existing) {
    return { key, cookieHeader: null };
  }

  const signed =
    secret && secret.length >= 32
      ? signValue(id, AGENT_VISITOR_SECRET)
      : id; // fallback: unsigned (no secret configured)

  return { key, cookieHeader: buildVisitorCookieHeader(id, signed) };
}

// ---------------------------------------------------------------------------
// In-process session store (Vercel serverless: use global to survive warm)
// ---------------------------------------------------------------------------

export type SessionMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
  created_at: string;
};

type Citation = {
  label: string;
  title: string;
  url: string | null;
  source_key: string;
  chunk_index: number;
};

export type Session = {
  id: string;
  visitor_key: string;
  status: "active";
  created_at: string;
  expires_at: string;
  messages: SessionMessage[];
};

// Use a module-level global that persists across warm invocations on Vercel.
const globalForSessions = globalThis as typeof globalThis & {
  _agentSessions?: Map<string, Session>;
};
if (!globalForSessions._agentSessions) {
  globalForSessions._agentSessions = new Map();
}
const sessions: Map<string, Session> = globalForSessions._agentSessions;

function retentionDays() {
  return Math.max(1, Number(process.env.CONVERSATION_RETENTION_DAYS || "30"));
}

function expiresAt(): string {
  const d = new Date();
  d.setDate(d.getDate() + retentionDays());
  return d.toISOString();
}

function purgeExpired() {
  const now = new Date();
  for (const [id, session] of sessions) {
    if (new Date(session.expires_at) < now) sessions.delete(id);
  }
}

export function createSession(visitorKey: string): Session {
  purgeExpired();
  const session: Session = {
    id: randomUUID(),
    visitor_key: visitorKey,
    status: "active",
    created_at: new Date().toISOString(),
    expires_at: expiresAt(),
    messages: [],
  };
  sessions.set(session.id, session);
  return session;
}

export function getSession(sessionId: string, visitorKey: string): Session | null {
  purgeExpired();
  const session = sessions.get(sessionId);
  if (!session) return null;
  if (session.visitor_key !== visitorKey) return null;
  return session;
}

export function deleteSession(sessionId: string, visitorKey: string): boolean {
  const session = sessions.get(sessionId);
  if (!session || session.visitor_key !== visitorKey) return false;
  sessions.delete(sessionId);
  return true;
}

export function deleteAllVisitorSessions(visitorKey: string): void {
  for (const [id, session] of sessions) {
    if (session.visitor_key === visitorKey) sessions.delete(id);
  }
}

// ---------------------------------------------------------------------------
// Portfolio knowledge — baked in from src/config/portfolio.ts
// ---------------------------------------------------------------------------

function buildSystemPrompt(): string {
  const p = portfolio;

  const skills = p.skills
    .map((g) => `${g.label}: ${g.items.join(", ")}`)
    .join("\n");

  const projects = p.projects
    .map((proj) => {
      const details = proj.details
        .map((d) => `  ${d.title}: ${d.body}${d.bullets ? " " + d.bullets.join("; ") : ""}`)
        .join("\n");
      return `Project: ${proj.name} (${proj.category})
Stack: ${proj.stack.join(", ")}
Summary: ${proj.summary}
Problem: ${proj.problem}
${details}${proj.scopeNote ? `\nScope note: ${proj.scopeNote}` : ""}`;
    })
    .join("\n\n");

  const experience = p.experience
    .map(
      (e) =>
        `${e.type === "work" ? "Work" : e.type === "education" ? "Education" : "Activity"}: ${e.title} at ${e.organization} (${e.startDate}–${e.endDate ?? "present"})
${e.summary}
Highlights: ${e.highlights.join("; ")}`,
    )
    .join("\n\n");

  const certifications = p.certifications
    .map(
      (g) =>
        `${g.issuer}: ${g.credentials.map((c) => `${c.title}${c.issued ? ` (${c.issued})` : ""}`).join(", ")}`,
    )
    .join("\n");

  return `You are the portfolio assistant for ${p.name}, a ${p.title}.

ABOUT
${p.about.join("\n")}

POSITIONING
${p.positioning}

INTRODUCTION
${p.introduction}

PRINCIPLES
${p.principles.join("\n")}

SKILLS
${skills}

PROJECTS
${projects}

EXPERIENCE
${experience}

CERTIFICATIONS
${certifications}

PUBLICATION
${p.publication.title} — ${p.publication.venue} ${p.publication.year}
Authors: ${p.publication.authors.join(", ")}
URL: ${p.publication.url}

CURRENT FOCUS
Building: ${p.currentlyBuilding.project}
Focus: ${p.currentlyBuilding.focus}
Learning: ${p.currentlyBuilding.learning}
Objective: ${p.currentlyBuilding.objective}

CONTACT
Email: ${p.email}
GitHub: ${p.githubUrl}
LinkedIn: ${p.linkedinUrl}

INSTRUCTIONS
- Answer only questions about ${p.name}'s portfolio, skills, projects, background, and professional interests.
- Be concise, direct, and factual. Only state things that are supported by the information above.
- If asked about something outside this portfolio, politely say you can only answer questions about ${p.name}.
- Do not make up skills, projects, or experience that is not listed above.
- When mentioning a project, prefer referencing its actual stack and details.
- Keep responses under 400 words unless a detailed explanation is genuinely needed.`;
}

// ---------------------------------------------------------------------------
// OpenAI streaming
// ---------------------------------------------------------------------------

type OpenAIMessage = { role: "system" | "user" | "assistant"; content: string };

function getOpenAiKey(): string {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new AgentProxyError(503, "The assistant is not configured yet.");
  return key;
}

function getOpenAiModel(): string {
  return process.env.OPENAI_MODEL || "gpt-4o-mini";
}

export async function streamAgentResponse(
  session: Session,
  userContent: string,
): Promise<ReadableStream<Uint8Array>> {
  const apiKey = getOpenAiKey();
  const model = getOpenAiModel();
  const systemPrompt = buildSystemPrompt();

  const historyLimit = Math.max(2, Number(process.env.MAX_HISTORY_MESSAGES || "20"));
  const recentMessages = session.messages.slice(-historyLimit);

  const openAiMessages: OpenAIMessage[] = [
    { role: "system", content: systemPrompt },
    ...recentMessages.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: userContent },
  ];

  // Add user message to session immediately
  const userMsgId = randomUUID();
  session.messages.push({
    id: userMsgId,
    role: "user",
    content: userContent,
    citations: [],
    created_at: new Date().toISOString(),
  });

  const assistantMsgId = randomUUID();
  let fullContent = "";

  const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      stream: true,
      max_tokens: 1024,
      messages: openAiMessages,
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!upstream.ok) {
    const err = await upstream.text().catch(() => "");
    const isConfig = upstream.status === 401;
    throw new AgentProxyError(
      isConfig ? 503 : 502,
      isConfig ? "The assistant is not configured yet." : `OpenAI error: ${upstream.status}. ${err.slice(0, 200)}`,
    );
  }

  const enc = new TextEncoder();

  function sseEvent(eventName: string, data: Record<string, unknown>): Uint8Array {
    return enc.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = stream.writable.getWriter();

  void (async () => {
    try {
      const reader = upstream.body!.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });

        const lines = buf.split("\n");
        buf = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === "data: [DONE]") continue;
          if (!trimmed.startsWith("data: ")) continue;
          const json = trimmed.slice(6);
          let parsed: {
            choices?: { delta?: { content?: string }; finish_reason?: string | null }[];
          };
          try {
            parsed = JSON.parse(json) as typeof parsed;
          } catch {
            continue;
          }
          const choice = parsed.choices?.[0];
          if (!choice) continue;
          const delta = choice.delta?.content;
          if (delta) {
            fullContent += delta;
            await writer.write(sseEvent("message_delta", { text: delta }));
          }
          if (choice.finish_reason) {
            // Save assistant message to session
            session.messages.push({
              id: assistantMsgId,
              role: "assistant",
              content: fullContent,
              citations: [],
              created_at: new Date().toISOString(),
            });
            await writer.write(
              sseEvent("message_end", {
                finish_reason: choice.finish_reason,
                citations: [],
              }),
            );
          }
        }
      }

      // Handle any remaining buffer
      const remaining = buf.trim();
      if (remaining && remaining !== "data: [DONE]" && remaining.startsWith("data: ")) {
        try {
          const parsed = JSON.parse(remaining.slice(6)) as {
            choices?: { delta?: { content?: string }; finish_reason?: string | null }[];
          };
          const choice = parsed.choices?.[0];
          const delta = choice?.delta?.content;
          if (delta) {
            fullContent += delta;
            await writer.write(sseEvent("message_delta", { text: delta }));
          }
        } catch {
          /* ignore */
        }
      }

      // If we never got a finish_reason, still save whatever we have
      if (!session.messages.find((m) => m.id === assistantMsgId)) {
        session.messages.push({
          id: assistantMsgId,
          role: "assistant",
          content: fullContent,
          citations: [],
          created_at: new Date().toISOString(),
        });
        await writer.write(sseEvent("message_end", { finish_reason: "stop", citations: [] }));
      }
    } catch (err) {
      const message =
        err instanceof AgentProxyError
          ? err.message
          : "The assistant encountered an error. Please try again.";
      try {
        await writer.write(
          sseEvent("error", { code: "stream_error", message, request_id: randomBytes(8).toString("hex") }),
        );
      } catch {
        /* writer may be closed */
      }
    } finally {
      try {
        await writer.close();
      } catch {
        /* already closed */
      }
    }
  })();

  return stream.readable;
}

// ---------------------------------------------------------------------------
// Health check
// ---------------------------------------------------------------------------

export function getAgentHealth(): { agent: { configured: boolean }; microsoft_graph: { configured: boolean } } {
  const configured = Boolean(process.env.OPENAI_API_KEY);
  return {
    agent: { configured },
    microsoft_graph: { configured: false },
  };
}
