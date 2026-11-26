"use client";

import { useState, type FormEvent } from "react";

export function ContactForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [messageLength, setMessageLength] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setSuccess(false);
    const form = event.currentTarget;

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to send your message.");
      form.reset();
      setMessageLength(0);
      setSuccess(true);
      setMessage("Your message has been sent. Thank you for reaching out.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to send your message.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="form-panel" onSubmit={submit}>
      <div className="form-grid">
        <div className="form-row">
          <div className="field">
            <label htmlFor="contact-name">Name</label>
            <input id="contact-name" name="name" autoComplete="name" minLength={2} maxLength={80} required />
          </div>
          <div className="field">
            <label htmlFor="contact-email">Email</label>
            <input id="contact-email" name="email" type="email" autoComplete="email" maxLength={254} required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="contact-subject">Subject</label>
          <input id="contact-subject" name="subject" minLength={3} maxLength={160} required />
        </div>
        <div className="field">
          <div className="field-label-row">
            <label htmlFor="contact-message">Message</label>
            <span className="field-counter" aria-hidden="true">{messageLength} / 3000</span>
          </div>
          <textarea id="contact-message" name="message" minLength={20} maxLength={3000} required onChange={(event) => setMessageLength(event.currentTarget.value.length)} />
        </div>
        <div className="honeypot" aria-hidden="true">
          <label htmlFor="contact-website">Website</label>
          <input id="contact-website" name="website" tabIndex={-1} autoComplete="off" />
        </div>
        <button className={`button ${pending ? "is-loading" : ""}`} type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send message"}
        </button>
        {message && <p className={`form-message ${success ? "is-success" : "is-error"}`} role="status">{message}</p>}
        <p className="form-note">Your message is used only to respond to this enquiry.</p>
      </div>
    </form>
  );
}
