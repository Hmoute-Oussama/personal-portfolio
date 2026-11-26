"use client";

import { useState, type FormEvent } from "react";

export function RecommendationForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [contentLength, setContentLength] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setSuccess(false);
    const form = event.currentTarget;

    try {
      const response = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to submit your recommendation.");
      form.reset();
      setContentLength(0);
      setSuccess(true);
      setMessage("Thank you. Your recommendation has been submitted for review.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to submit your recommendation.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form-panel" onSubmit={submit}>
      <h3>Leave a recommendation</h3>
      <p className="form-intro">Share what it was like to work with me. Submissions are reviewed before publication.</p>
      <div className="form-grid">
        <div className="form-row">
          <div className="field">
            <label htmlFor="recommendation-name">Name</label>
            <input id="recommendation-name" name="name" autoComplete="name" minLength={2} maxLength={80} required />
          </div>
          <div className="field">
            <label htmlFor="recommendation-title">Title <span className="field-hint">optional</span></label>
            <input id="recommendation-title" name="title" autoComplete="organization-title" maxLength={120} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="recommendation-relationship">Relationship <span className="field-hint">optional</span></label>
          <input id="recommendation-relationship" name="relationship" placeholder="e.g. teammate, manager, collaborator" maxLength={120} />
        </div>
        <div className="field">
          <div className="field-label-row">
            <label htmlFor="recommendation-content">Recommendation</label>
            <span className="field-counter" aria-hidden="true">{contentLength} / 1500</span>
          </div>
          <textarea id="recommendation-content" name="content" minLength={20} maxLength={1500} required onChange={(event) => setContentLength(event.currentTarget.value.length)} />
        </div>
        <div className="honeypot" aria-hidden="true">
          <label htmlFor="recommendation-website">Website</label>
          <input id="recommendation-website" name="website" tabIndex={-1} autoComplete="off" />
        </div>
        <button className={`button ${pending ? "is-loading" : ""}`} type="submit" disabled={pending}>
          {pending ? "Submitting…" : "Submit recommendation"}
        </button>
        {message && <p className={`form-message ${success ? "is-success" : "is-error"}`} role="status">{message}</p>}
      </div>
    </form>
  );
}
