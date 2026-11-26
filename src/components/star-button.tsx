"use client";

import { useEffect, useRef, useState } from "react";

export function StarButton() {
  const [total, setTotal] = useState<number | null>(null);
  const [starred, setStarred] = useState(false);
  const [pending, setPending] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [message, setMessage] = useState("");
  const animationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/star", { signal: controller.signal, cache: "no-store" })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data: { total: number; starred: boolean }) => {
        setTotal(data.total);
        setStarred(data.starred);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage("Star count unavailable.");
      });

    return () => {
      controller.abort();
      if (animationTimer.current) clearTimeout(animationTimer.current);
    };
  }, []);

  async function giveStar() {
    if (pending || starred) return;
    setPending(true);
    setMessage("");

    try {
      const response = await fetch("/api/star", { method: "POST" });
      const data = (await response.json()) as { total?: number; error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to save your star.");

      setTotal(data.total ?? 0);
      setStarred(true);
      setAnimating(true);
      animationTimer.current = setTimeout(() => setAnimating(false), 450);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save your star.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="footer-star">
      <button
        type="button"
        className={`star-button ${starred ? "is-active" : ""} ${animating ? "is-animating" : ""}`}
        onClick={giveStar}
        disabled={pending || starred}
        aria-label={starred ? "You starred this portfolio" : "Give this portfolio a star"}
        aria-live="polite"
      >
        <span className="star-symbol" aria-hidden="true">★</span>
        <span>{starred ? "Starred" : "Give a star"}</span>
        <span>{total ?? "—"}</span>
      </button>
      {message && <span className="form-message is-error" role="status">{message}</span>}
    </div>
  );
}
