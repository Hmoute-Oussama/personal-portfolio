"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

export function AdminLoginForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = event.currentTarget;

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: new FormData(form).get("password") }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to sign in.");
      router.replace("/admin");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to sign in.");
      setPending(false);
    }
  }

  return (
    <form className="login-card" onSubmit={submit}>
      <span className="section-kicker">Private area</span>
      <h1>Portfolio administration</h1>
      <p>Sign in to review recommendations, messages, and interaction statistics.</p>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="admin-password">Administrator password</label>
          <input id="admin-password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <button className="button" type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
        {message && <p className="form-message is-error" role="alert">{message}</p>}
      </div>
    </form>
  );
}
