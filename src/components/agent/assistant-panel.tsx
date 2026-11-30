"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { MeetingBooking } from "@/components/agent/meeting-booking";
import {
  AgentRequestError,
  createConversation,
  deleteConversation,
  eraseVisitorData,
  getAgentStatus,
  loadConversation,
  streamMessage,
} from "@/lib/agent/client";
import { createSseParser, toolLabel } from "@/lib/agent/stream";
import type {
  AgentStreamEvent,
  ConversationMessage,
  IntegrationStatus,
  ToolActivity,
} from "@/lib/agent/types";

type DisplayMessage = ConversationMessage & {
  tools?: ToolActivity[];
  pending?: boolean;
};

type Tab = "ask" | "meeting";

const SESSION_KEY = "portfolio_agent_session";
const CONSENT_KEY = "portfolio_agent_consent";
const suggestions = [
  "What are Oussama's current technical interests?",
  "Which project best demonstrates DevSecOps work?",
  "What is his educational background?",
];

function messageId() {
  return crypto.randomUUID();
}

export function AssistantPanel() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("ask");
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [statusError, setStatusError] = useState(false);
  const [statusRequest, setStatusRequest] = useState(0);
  const [sessionId, setSessionId] = useState("");
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [consented, setConsented] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const launcherRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const initializingRef = useRef(false);

  const ensureSession = useCallback(async () => {
    if (sessionId) return sessionId;
    if (initializingRef.current) return "";
    initializingRef.current = true;
    setInitializing(true);
    setError("");
    try {
      const stored = sessionStorage.getItem(SESSION_KEY);
      if (stored) {
        try {
          const conversation = await loadConversation(stored);
          setMessages(conversation.messages.map((message) => ({ ...message, tools: [] })));
          setSessionId(conversation.id);
          sessionStorage.setItem(SESSION_KEY, conversation.id);
          return conversation.id;
        } catch (caught) {
          if (caught instanceof AgentRequestError && caught.status !== 404) throw caught;
          sessionStorage.removeItem(SESSION_KEY);
        }
      }
      const conversation = await createConversation();
      setSessionId(conversation.id);
      setMessages([]);
      sessionStorage.setItem(SESSION_KEY, conversation.id);
      sessionStorage.setItem(CONSENT_KEY, "true");
      setConsented(true);
      return conversation.id;
    } catch (caught) {
      setError(caught instanceof AgentRequestError ? caught.message : "The conversation could not be started.");
      return "";
    } finally {
      initializingRef.current = false;
      setInitializing(false);
    }
  }, [sessionId]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    getAgentStatus()
      .then((nextStatus) => {
        if (!active) return;
        setStatus(nextStatus);
        setStatusError(false);
      })
      .catch(() => {
        if (!active) return;
        setStatus(null);
        setStatusError(true);
      });
    return () => { active = false; };
  }, [open, statusRequest]);

  useEffect(() => {
    if (!open || !status?.agent.configured || sessionId) return;
    if (sessionStorage.getItem(CONSENT_KEY) !== "true") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void ensureSession();
    });
    return () => { cancelled = true; };
  }, [ensureSession, open, sessionId, status?.agent.configured]);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    messagesRef.current?.scrollTo({
      top: messagesRef.current.scrollHeight,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [messages, streaming]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => panelRef.current?.querySelector<HTMLButtonElement>(".agent-close")?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || tab !== "ask" || !sessionId) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open, tab, sessionId]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (pathname.startsWith("/admin")) abortRef.current?.abort();
  }, [pathname]);

  function closePanel() {
    setOpen(false);
    launcherRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") closePanel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function startConversation() {
    setConsented(true);
    sessionStorage.setItem(CONSENT_KEY, "true");
    await ensureSession();
  }

  function updateAssistant(id: string, update: (message: DisplayMessage) => DisplayMessage) {
    setMessages((current) => current.map((message) => message.id === id ? update(message) : message));
  }

  async function sendMessage(content: string) {
    const trimmed = content.trim();
    if (!trimmed || streaming) return;
    const activeSession = await ensureSession();
    if (!activeSession) return;
    const assistantId = messageId();
    const userMessage: DisplayMessage = {
      id: messageId(),
      role: "user",
      content: trimmed,
      citations: [],
      created_at: new Date().toISOString(),
    };
    const assistantMessage: DisplayMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      citations: [],
      created_at: new Date().toISOString(),
      tools: [],
      pending: true,
    };
    setMessages((current) => [...current, userMessage, assistantMessage]);
    setInput("");
    setError("");
    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const response = await streamMessage(activeSession, trimmed, controller.signal);
      if (!response.ok || !response.body) {
        let message = "The assistant could not answer. Please try again.";
        try {
          const body = await response.json() as { error?: string | { message?: string } };
          if (typeof body.error === "string") message = body.error;
          else if (body.error?.message) message = body.error.message;
        } catch {
          message = "The assistant could not answer. Please try again.";
        }
        throw new AgentRequestError(response.status, message);
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = createSseParser();
      let receivedText = false;
      const applyEvent = (event: AgentStreamEvent) => {
        if (event.type === "message_delta") {
          if (event.text) receivedText = true;
          updateAssistant(assistantId, (message) => ({ ...message, content: message.content + event.text }));
        } else if (event.type === "message_end") {
          updateAssistant(assistantId, (message) => ({ ...message, citations: event.citations }));
        } else if (event.type === "tool_start") {
          const activity: ToolActivity = {
            id: event.tool_call_id || messageId(),
            name: event.name,
            status: "running",
          };
          updateAssistant(assistantId, (message) => ({ ...message, tools: [...(message.tools || []), activity] }));
        } else if (event.type === "tool_end") {
          updateAssistant(assistantId, (message) => {
            const tools = message.tools || [];
            const exactIndex = tools.findIndex((tool) => tool.id === event.tool_call_id);
            const runningIndexes = tools.flatMap((tool, index) => tool.status === "running" ? [index] : []);
            const targetIndex = exactIndex >= 0 ? exactIndex : runningIndexes.at(-1);
            return {
              ...message,
              tools: tools.map((tool, index) => (
                index === targetIndex ? { ...tool, status: event.status } : tool
              )),
            };
          });
        } else if (event.type === "tool_denied") {
          updateAssistant(assistantId, (message) => ({
            ...message,
            tools: [...(message.tools || []), {
              id: event.tool_call_id || messageId(),
              name: event.name,
              status: "denied",
            }],
          }));
        } else if (event.type === "error") {
          throw new AgentRequestError(502, event.message || "The response stream was interrupted.");
        }
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const event of parser.push(decoder.decode(value, { stream: true }))) applyEvent(event);
      }
      for (const event of parser.push(decoder.decode())) applyEvent(event);
      for (const event of parser.finish()) applyEvent(event);
      if (!receivedText) {
        updateAssistant(assistantId, (message) => ({
          ...message,
          content: message.content || "I could not produce a verified answer. Please try rephrasing the question.",
        }));
      }
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") {
        updateAssistant(assistantId, (message) => ({
          ...message,
          content: message.content || "Response stopped.",
        }));
      } else {
        const message = caught instanceof AgentRequestError ? caught.message : "The response stream was interrupted.";
        setError(message);
        updateAssistant(assistantId, (current) => ({
          ...current,
          content: current.content || "I could not complete that request safely.",
        }));
      }
    } finally {
      updateAssistant(assistantId, (message) => ({
        ...message,
        pending: false,
        tools: (message.tools || []).map((tool) => tool.status === "running" ? { ...tool, status: "failed" } : tool),
      }));
      setStreaming(false);
      abortRef.current = null;
    }
  }

  async function clearConversation() {
    if (!sessionId || streaming || !window.confirm("Delete this conversation? This cannot be undone.")) return;
    setInitializing(true);
    try {
      const response = await deleteConversation(sessionId);
      if (!response.ok && response.status !== 404) throw new Error("Delete failed");
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(CONSENT_KEY);
      setSessionId("");
      setMessages([]);
      setConsented(false);
      setError("");
    } catch {
      setError("The conversation could not be deleted. Please try again.");
    } finally {
      setInitializing(false);
    }
  }

  async function eraseAllData() {
    if (streaming || initializing || !window.confirm("Erase all conversations and meeting requests associated with this browser? Any active calendar booking will be cancelled. This cannot be undone.")) return;
    setInitializing(true);
    try {
      const response = await eraseVisitorData();
      if (!response.ok && response.status !== 404) throw new Error("Erasure failed");
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(CONSENT_KEY);
      setSessionId("");
      setMessages([]);
      setConsented(false);
      setError("");
    } catch {
      setError("Your data could not be erased safely. Please try again.");
    } finally {
      setInitializing(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(input);
    }
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const nextTab: Tab = event.key === "Home" ? "ask" : event.key === "End" ? "meeting" : tab === "ask" ? "meeting" : "ask";
    setTab(nextTab);
    document.getElementById(nextTab === "ask" ? "ask-tab" : "meeting-tab")?.focus();
  }

  if (pathname.startsWith("/admin")) return null;

  return (
    <>
      <button
        ref={launcherRef}
        className={`agent-launcher ${open ? "is-open" : ""}`}
        type="button"
        aria-expanded={open}
        aria-controls="portfolio-assistant"
        aria-label={open ? "Close portfolio assistant" : "Open portfolio assistant"}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="agent-launcher-mark" aria-hidden="true">*</span>
        <span>{open ? "Close" : "Ask"}</span>
        <span className="agent-launcher-index" aria-hidden="true">AI</span>
      </button>
      {open && (
        <section ref={panelRef} id="portfolio-assistant" className="agent-panel" role="dialog" aria-modal="false" aria-labelledby="agent-title">
          <header className="agent-header">
            <div>
              <span className="agent-header-kicker">Portfolio index / assistant</span>
              <h2 id="agent-title">Ask about the work.</h2>
            </div>
            <button className="agent-close" type="button" onClick={closePanel} aria-label="Close assistant">×</button>
          </header>
          <div className="agent-tabs" role="tablist" aria-label="Assistant sections">
            <button id="ask-tab" role="tab" aria-selected={tab === "ask"} aria-controls="ask-panel" className={tab === "ask" ? "is-active" : ""} onClick={() => setTab("ask")} onKeyDown={onTabKeyDown}>Conversation</button>
            <button id="meeting-tab" role="tab" aria-selected={tab === "meeting"} aria-controls="meeting-panel" className={tab === "meeting" ? "is-active" : ""} onClick={() => setTab("meeting")} onKeyDown={onTabKeyDown}>Book a meeting</button>
          </div>
          {tab === "ask" ? (
            <div id="ask-panel" className="agent-tab-panel" role="tabpanel" aria-labelledby="ask-tab">
              <div className="agent-status-line">
                <span className={`agent-status-dot ${status?.agent.configured ? "is-ready" : ""}`} aria-hidden="true" />
                <span>{statusError ? "Status unavailable" : status?.agent.configured ? "Knowledge-grounded responses" : status ? "Assistant not configured" : "Checking configuration…"}</span>
              </div>
              {statusError ? (
                <div className="agent-empty">
                  <span className="meta-label">Assistant / connection error</span>
                  <h3>The service status could not be checked.</h3>
                  <p>No answer or availability is being simulated while the connection is unavailable.</p>
                  <button className="button button-secondary button-small" type="button" onClick={() => { setStatusError(false); setStatusRequest((current) => current + 1); }}>Check again</button>
                </div>
              ) : !status ? (
                <div className="agent-empty" aria-live="polite">
                  <span className="meta-label">Assistant / checking</span>
                  <h3>Checking the live service…</h3>
                  <p>The panel will only offer a conversation after the backend confirms it is configured.</p>
                  <span className="agent-spinner agent-spinner--dark" aria-hidden="true" />
                </div>
              ) : !status.agent.configured ? (
                <div className="agent-empty">
                  <span className="meta-label">Assistant / unavailable</span>
                  <h3>The live assistant is not configured yet.</h3>
                  <p>No answer is being simulated. Explore the portfolio directly or use the contact section.</p>
                  <Link className="button button-secondary button-small" href="#contact" onClick={closePanel}>Contact Oussama</Link>
                </div>
              ) : !consented || !sessionId ? (
                <div className="agent-consent">
                  <span className="agent-consent-number" aria-hidden="true">01</span>
                  <h3>A grounded conversation, not a generic chatbot.</h3>
                  <p>Answers are limited to verified portfolio records and public project knowledge. Conversations are retained for a limited period and can be deleted here at any time.</p>
                  <ul>
                    <li>No private calendar details are exposed.</li>
                    <li>Meeting bookings always require your explicit confirmation.</li>
                    <li>Retrieved sources are shown as citations.</li>
                  </ul>
                  <button className="button" type="button" onClick={startConversation} disabled={initializing || statusError || !status?.agent.configured}>
                    {initializing ? "Starting…" : "Start a conversation"}<span aria-hidden="true">↗</span>
                  </button>
                </div>
              ) : (
                <>
                  <div ref={messagesRef} className="agent-messages" aria-live="polite" aria-busy={streaming}>
                    {messages.length === 0 && (
                      <div className="agent-welcome">
                        <span className="meta-label">Start with a question</span>
                        <h3>What would you like to understand?</h3>
                        <div className="agent-suggestions">
                          {suggestions.map((suggestion) => (
                            <button key={suggestion} type="button" onClick={() => void sendMessage(suggestion)} disabled={streaming}>{suggestion}<span aria-hidden="true">↗</span></button>
                          ))}
                        </div>
                      </div>
                    )}
                    {messages.map((message) => (
                      <article key={message.id} className={`agent-message agent-message--${message.role}`}>
                        <span className="agent-message-role">{message.role === "assistant" ? "Portfolio assistant" : "You"}</span>
                        {message.tools && message.tools.length > 0 && (
                          <div className="agent-tools" aria-label="Source lookup activity">
                            {message.tools.map((tool) => (
                              <span key={tool.id} className={`agent-tool is-${tool.status}`}>
                                <span aria-hidden="true" />
                                {toolLabel(tool.name)}
                              </span>
                            ))}
                          </div>
                        )}
                        <p>{message.content}{message.pending && <span className="agent-caret" aria-hidden="true" />}</p>
                        {message.citations.length > 0 && (
                          <div className="agent-citations">
                            <span className="meta-label">Sources</span>
                            <ul>
                              {message.citations.map((citation) => (
                                <li key={`${citation.source_key}:${citation.chunk_index}`}>
                                  <span>{citation.label}</span>
                                  {citation.url ? <a href={citation.url} target="_blank" rel="noreferrer">{citation.title}</a> : <strong>{citation.title}</strong>}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                  {error && <p className="form-message is-error agent-error" role="alert">{error}</p>}
                  <form className="agent-composer" onSubmit={onSubmit}>
                    <label className="sr-only" htmlFor="agent-message">Message the portfolio assistant</label>
                    <textarea id="agent-message" ref={inputRef} value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={onInputKeyDown} maxLength={4000} rows={2} placeholder="Ask about a project, skill, or background…" disabled={streaming} />
                    <div className="agent-composer-footer">
                      <button className="agent-delete" type="button" onClick={clearConversation} disabled={streaming || initializing}>Delete conversation</button>
                      <button className="agent-delete" type="button" onClick={eraseAllData} disabled={streaming || initializing}>Erase my data</button>
                      <button className="agent-send" type="submit" disabled={streaming || !input.trim()} aria-label="Send message">
                        {streaming ? <span className="agent-spinner" aria-hidden="true" /> : <span aria-hidden="true">↑</span>}
                      </button>
                    </div>
                  </form>
                  <p className="agent-disclaimer">Verified portfolio sources only. Important claims should be checked against the original material.</p>
                </>
              )}
            </div>
          ) : (
            <div id="meeting-panel" className="agent-tab-panel agent-tab-panel--meeting" role="tabpanel" aria-labelledby="meeting-tab">
              {statusError ? (
                <div className="agent-empty">
                  <span className="meta-label">Scheduling / connection error</span>
                  <h3>Calendar status could not be checked.</h3>
                  <p>Availability cannot be requested until the scheduling service responds.</p>
                  <button className="button button-secondary button-small" type="button" onClick={() => { setStatusError(false); setStatusRequest((current) => current + 1); }}>Check again</button>
                </div>
              ) : !status ? (
                <div className="agent-empty" aria-live="polite">
                  <span className="meta-label">Scheduling / checking</span>
                  <h3>Checking calendar configuration…</h3>
                  <p>No availability is shown until the scheduling service responds.</p>
                  <span className="agent-spinner agent-spinner--dark" aria-hidden="true" />
                </div>
              ) : <MeetingBooking configured={status.microsoft_graph.configured} />}
            </div>
          )}
        </section>
      )}
    </>
  );
}
