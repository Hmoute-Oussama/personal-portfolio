import { describe, expect, it } from "vitest";
import { createSseParser, toolLabel } from "./stream";

function frame(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

describe("createSseParser", () => {
  it("parses multiple events and normalizes CRLF", () => {
    const parser = createSseParser();
    const events = parser.push(
      `${frame("message_delta", { text: "Hello" }).replaceAll("\n", "\r\n")}event: message_end\r\ndata: {"finish_reason":"stop","citations":[]}\r\n\r\n`,
    );
    expect(events).toEqual([
      { type: "message_delta", text: "Hello" },
      { type: "message_end", finish_reason: "stop", citations: [] },
    ]);
  });

  it("handles events and CRLF pairs split across chunks", () => {
    const parser = createSseParser();
    const events = [
      ...parser.push("event: message_de"),
      ...parser.push("lta\r"),
      ...parser.push("\ndata: {\"text\":\"streamed\"}\r"),
      ...parser.push("\n\r"),
      ...parser.push("\n"),
    ];
    expect(events).toEqual([{ type: "message_delta", text: "streamed" }]);
  });

  it("ignores malformed JSON, unknown events, and non-object payloads", () => {
    const parser = createSseParser();
    expect(parser.push(
      "event: message_delta\ndata: {broken}\n\n"
      + frame("future_event", { text: "ignored" })
      + frame("message_delta", ["not-an-object"]),
    )).toEqual([]);
  });

  it("validates citations and only allows HTTP(S) links", () => {
    const parser = createSseParser();
    const events = parser.push(frame("message_end", {
      finish_reason: "stop",
      citations: [
        {
          label: "K1",
          title: "Canonical profile",
          source_key: "profile",
          chunk_index: 0,
          url: "https://example.com/profile",
        },
        {
          label: "K2",
          title: "Public repository",
          source_key: "repository",
          chunk_index: 2,
          url: "http://example.com/repository",
        },
        { label: "K3", title: "Unsafe", source_key: "unsafe", chunk_index: 1, url: "javascript:alert(1)" },
        { label: "bad", title: "Bad label", source_key: "bad", chunk_index: 1, url: null },
        { label: "K4", title: "Bad chunk", source_key: "bad", chunk_index: -1, url: null },
      ],
    }));
    expect(events).toEqual([{
      type: "message_end",
      finish_reason: "stop",
      citations: [
        { label: "K1", title: "Canonical profile", source_key: "profile", chunk_index: 0, url: "https://example.com/profile" },
        { label: "K2", title: "Public repository", source_key: "repository", chunk_index: 2, url: "http://example.com/repository" },
        { label: "K3", title: "Unsafe", source_key: "unsafe", chunk_index: 1, url: null },
      ],
    }]);
  });

  it("bounds streamed text and error details", () => {
    const parser = createSseParser();
    const events = parser.push(
      frame("message_delta", { text: "x".repeat(30_000) })
      + frame("error", { code: "c".repeat(200), message: "m".repeat(800), request_id: "r".repeat(200) }),
    );
    expect(events[0]).toEqual({ type: "message_delta", text: "x".repeat(20_000) });
    expect(events[1]).toEqual({ type: "error", code: "c".repeat(100), message: "m".repeat(500), request_id: "r".repeat(100) });
  });

  it("parses safe tool activity and sanitizes denied reasons", () => {
    const parser = createSseParser();
    expect(parser.push(
      frame("tool_start", { tool_call_id: "call-1", name: "search_portfolio_knowledge" })
      + frame("tool_end", { tool_call_id: "call-1", status: "succeeded" })
      + frame("tool_end", { tool_call_id: "call-2", status: "unexpected" })
      + frame("tool_denied", { tool_call_id: "call-3", name: "private_calendar", reason: "r".repeat(200) }),
    )).toEqual([
      { type: "tool_start", tool_call_id: "call-1", name: "search_portfolio_knowledge" },
      { type: "tool_end", tool_call_id: "call-1", status: "succeeded" },
      { type: "tool_end", tool_call_id: "call-2", status: "succeeded" },
      { type: "tool_denied", tool_call_id: "call-3", name: "private_calendar", reason: "r".repeat(100) },
    ]);
  });

  it("flushes an unterminated final event and resets its buffer", () => {
    const parser = createSseParser();
    expect(parser.push('event: message_delta\ndata: {"text":"tail"}')).toEqual([]);
    expect(parser.finish()).toEqual([{ type: "message_delta", text: "tail" }]);
    expect(parser.finish()).toEqual([]);
  });

  it("joins multiline data fields before decoding JSON", () => {
    const parser = createSseParser();
    expect(parser.push('event: message_delta\ndata: {"text":\ndata: "joined"}\n\n')).toEqual([
      { type: "message_delta", text: "joined" },
    ]);
  });

  it("uses friendly labels without exposing raw internal names", () => {
    expect(toolLabel("search_portfolio_knowledge")).toBe("Searching the portfolio knowledge base");
    expect(toolLabel("unknown_internal_tool")).toBe("Consulting portfolio records");
  });
});
