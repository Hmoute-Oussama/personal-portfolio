"use client";

import { useEffect, useRef, useState } from "react";

export function CopyEmail({ email }: { email: string }) {
  const [message, setMessage] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(email);
      setMessage("Copied");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setMessage(""), 1800);
    } catch {
      setMessage("Copy unavailable");
    }
  }

  return (
    <span className="copy-feedback">
      <button className="email-link" type="button" onClick={copyEmail} aria-label={`Copy ${email} to clipboard`}>
        {email}
      </button>
      <span className="form-message" aria-live="polite">{message}</span>
    </span>
  );
}
