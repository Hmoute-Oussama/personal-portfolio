"use client";

import { useEffect, useState } from "react";

export function AppreciationButton({ slug, initialCount }: { slug: string; initialCount: number }) {
  const [count, setCount] = useState(initialCount);
  const [appreciated, setAppreciated] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/projects/${encodeURIComponent(slug)}/appreciate`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data: { total: number; appreciated: boolean }) => {
        setCount(data.total);
        setAppreciated(data.appreciated);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage("Count unavailable.");
      });
    return () => controller.abort();
  }, [slug]);

  async function appreciate() {
    if (pending || appreciated) return;
    setPending(true);
    setMessage("");

    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(slug)}/appreciate`, {
        method: "POST",
      });
      const data = (await response.json()) as { total?: number; error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to save your appreciation.");
      setCount(data.total ?? count);
      setAppreciated(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save your appreciation.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className={`appreciation-button ${appreciated ? "is-active" : ""}`}
        onClick={appreciate}
        disabled={pending || appreciated}
        aria-label={appreciated ? `You appreciated this project. ${count} total.` : `Appreciate this project. ${count} total.`}
      >
        <span aria-hidden="true">{appreciated ? "♥" : "♡"}</span>
        <span>{appreciated ? "Appreciated" : "Appreciate"}</span>
        <span>{count}</span>
      </button>
      {message && <span className="form-message is-error" role="status">{message}</span>}
    </div>
  );
}
