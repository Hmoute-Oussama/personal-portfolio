"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  AgentRequestError,
  cancelMeeting,
  confirmMeeting,
  refreshMeetingAvailability,
  requestMeeting,
} from "@/lib/agent/client";
import type {
  MeetingCancellationResponse,
  MeetingConfirmationResponse,
  MeetingSlot,
  MeetingUnknownResponse,
} from "@/lib/agent/types";

type WindowInput = { date: string; start: string; end: string };
type Step = "form" | "slots" | "confirmed" | "cancelled";

function dateKey(date: Date) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function defaultWindow(): WindowInput {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  if (date.getDay() === 6) date.setDate(date.getDate() + 2);
  if (date.getDay() === 0) date.setDate(date.getDate() + 1);
  return { date: dateKey(date), start: "09:00", end: "12:00" };
}

function newKey() {
  return crypto.randomUUID();
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function notificationLabel(value: string) {
  const labels: Record<string, string> = {
    sent: "Sent",
    failed: "Delivery failed",
    unknown: "Delivery status unknown",
    not_configured: "Not configured",
    not_retried: "Not retried",
    accepted: "Workflow accepted",
  };
  return labels[value] || "Status unavailable";
}

export function MeetingBooking({ configured }: { configured: boolean }) {
  const [step, setStep] = useState<Step>("form");
  const [windows, setWindows] = useState<WindowInput[]>([{ date: "", start: "09:00", end: "12:00" }]);
  const timeZone = "Your browser time zone";
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [meetingType, setMeetingType] = useState("Introductory call");
  const [purpose, setPurpose] = useState("");
  const [duration, setDuration] = useState(30);
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [consent, setConsent] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const [confirmKey, setConfirmKey] = useState("");
  const [token, setToken] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [slots, setSlots] = useState<MeetingSlot[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [confirmation, setConfirmation] = useState<MeetingConfirmationResponse | null>(null);
  const [unknown, setUnknown] = useState<MeetingUnknownResponse | null>(null);
  const [cancellation, setCancellation] = useState<MeetingCancellationResponse | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const requestKeyRef = useRef("");
  const confirmKeyRef = useRef("");

  const selectedSlot = useMemo(
    () => slots.find((slot) => slot.slot_id === selectedSlotId) || null,
    [selectedSlotId, slots],
  );

  function updateWindow(index: number, patch: Partial<WindowInput>) {
    setWindows((current) => current.map((window, position) => (
      position === index ? { ...window, ...patch } : window
    )));
  }

  function reset() {
    setStep("form");
    setWindows([defaultWindow()]);
    setSlots([]);
    setSelectedSlotId("");
    setToken("");
    setExpiresAt("");
    setConfirmation(null);
    setUnknown(null);
    setCancellation(null);
    setConsent(false);
    setError("");
    requestKeyRef.current = "";
    confirmKeyRef.current = "";
    setRequestKey("");
    setConfirmKey("");
  }

  function editDetails() {
    setStep("form");
    requestKeyRef.current = "";
    setRequestKey("");
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!consent) {
      setError("Consent is required before requesting a meeting.");
      return;
    }
    const preferredWindows = windows.map((window) => ({
      start_at: new Date(`${window.date}T${window.start}:00`).toISOString(),
      end_at: new Date(`${window.date}T${window.end}:00`).toISOString(),
    }));
    if (preferredWindows.some((window) => new Date(window.end_at) <= new Date(window.start_at))) {
      setError("Each preferred window must end after it starts.");
      return;
    }
    if (!requestKeyRef.current) {
      requestKeyRef.current = newKey();
      setRequestKey(requestKeyRef.current);
    }
    setPending(true);
    try {
      const response = await requestMeeting({
        full_name: fullName,
        email,
        organization,
        meeting_type: meetingType,
        purpose,
        preferred_windows: preferredWindows,
        time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        duration_minutes: duration,
        additional_info: additionalInfo,
        consent: true,
      }, requestKeyRef.current);
      setToken(response.confirmation_token);
      setExpiresAt(response.confirmation_expires_at);
      setSlots(response.slots);
      setSelectedSlotId(response.slots[0]?.slot_id || "");
      setStep("slots");
    } catch (caught) {
      setError(caught instanceof AgentRequestError ? caught.message : "The meeting request could not be processed.");
    } finally {
      setPending(false);
    }
  }

  async function refreshSlots() {
    if (!token) return;
    setPending(true);
    setError("");
    try {
      const response = await refreshMeetingAvailability(token);
      setToken(response.confirmation_token);
      setExpiresAt(response.confirmation_expires_at);
      setSlots(response.slots);
      setSelectedSlotId((current) => response.slots.some((slot) => slot.slot_id === current)
        ? current
        : response.slots[0]?.slot_id || "");
    } catch (caught) {
      setError(caught instanceof AgentRequestError ? caught.message : "Availability could not be refreshed.");
    } finally {
      setPending(false);
    }
  }

  async function submitConfirmation() {
    if (!selectedSlot) return;
    if (!confirmKeyRef.current) {
      confirmKeyRef.current = newKey();
      setConfirmKey(confirmKeyRef.current);
    }
    setPending(true);
    setError("");
    try {
      const response = await confirmMeeting({
        confirmation_token: token,
        slot_id: selectedSlot.slot_id,
        start_at: selectedSlot.start_at,
        end_at: selectedSlot.end_at,
        idempotency_key: confirmKeyRef.current,
        consent: true,
      });
      if (response.status === "unknown") {
        setUnknown(response);
      } else {
        setConfirmation(response);
        setStep("confirmed");
      }
    } catch (caught) {
      setError(caught instanceof AgentRequestError ? caught.message : "The booking could not be confirmed.");
    } finally {
      setPending(false);
    }
  }

  async function submitCancellation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmation) return;
    setPending(true);
    setError("");
    try {
      const response = await cancelMeeting(confirmation.meeting_id, cancelReason);
      setCancellation(response);
      setStep(response.status === "cancelled" ? "cancelled" : "confirmed");
      if (response.status === "unknown") setError(response.message);
    } catch (caught) {
      setError(caught instanceof AgentRequestError ? caught.message : "The meeting could not be cancelled.");
    } finally {
      setPending(false);
    }
  }

  if (!configured) {
    return (
      <div className="agent-empty">
        <span className="meta-label">Scheduling / unavailable</span>
        <h3>Calendar booking is not configured yet.</h3>
        <p>No availability is being shown or claimed. You can still reach Oussama through the contact section.</p>
        <Link className="button button-secondary button-small" href="#contact">Contact Oussama</Link>
      </div>
    );
  }

  if (step === "confirmed" && confirmation) {
    const safeJoinUrl = confirmation.join_url?.startsWith("https://") ? confirmation.join_url : null;
    return (
      <div className="meeting-result" aria-live="polite">
        <span className="meeting-result-mark" aria-hidden="true">OK</span>
        <span className="meta-label">Booking / confirmed</span>
        <h3>Your meeting is on the calendar.</h3>
        <p>{formatTime(confirmation.start_at)} — {formatTime(confirmation.end_at)}</p>
        {safeJoinUrl && <a className="button button-small" href={safeJoinUrl} target="_blank" rel="noreferrer">Open Teams meeting <span aria-hidden="true">↗</span></a>}
        <dl className="meeting-notification-list">
          {Object.entries(confirmation.notifications).map(([role, status]) => (
            <div key={role}><dt>{role === "power_automate" ? "Workflow" : role}</dt><dd>{notificationLabel(status)}</dd></div>
          ))}
        </dl>
        {cancellation?.status === "unknown" && <p className="form-message is-error">{cancellation.message}</p>}
        <form className="meeting-cancel" onSubmit={submitCancellation}>
          <label className="field">
            <span>Need to cancel?</span>
            <textarea value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} maxLength={500} rows={2} placeholder="Optional reason" />
          </label>
          <button className="text-link" type="submit" disabled={pending}>{pending ? "Cancelling…" : "Cancel this meeting"}</button>
        </form>
        {error && <p className="form-message is-error" role="alert">{error}</p>}
      </div>
    );
  }

  if (step === "cancelled") {
    return (
      <div className="agent-empty" aria-live="polite">
        <span className="meta-label">Booking / cancelled</span>
        <h3>The meeting was cancelled.</h3>
        <p>{cancellation?.message}</p>
        <button className="button button-secondary button-small" type="button" onClick={reset}>Start another request</button>
      </div>
    );
  }

  if (step === "slots") {
    return (
      <div className="meeting-slots">
        <div className="meeting-step-heading">
          <span className="meta-label">Step 02 / choose a time</span>
          <h3>Select a verified slot.</h3>
          <p>These times were derived from the owner&apos;s free/busy calendar. Availability is checked again before booking.</p>
        </div>
        {slots.length ? (
          <fieldset className="slot-list">
            <legend className="sr-only">Available meeting times</legend>
            {slots.map((slot) => (
              <label key={slot.slot_id} className={`slot-option ${selectedSlotId === slot.slot_id ? "is-selected" : ""}`}>
                <input type="radio" name="meeting-slot" value={slot.slot_id} checked={selectedSlotId === slot.slot_id} onChange={() => setSelectedSlotId(slot.slot_id)} disabled={Boolean(unknown)} />
                <span>{slot.label}</span>
                <span aria-hidden="true">↗</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <div className="agent-empty">
            <h4>No bookable slots in that window.</h4>
            <p>Try a different preferred window or refresh availability.</p>
          </div>
        )}
        <div className="meeting-slot-actions">
          <button className="button button-secondary button-small" type="button" onClick={refreshSlots} disabled={pending || Boolean(unknown)}>Refresh availability</button>
          {slots.length > 0 && <button className="button button-small" type="button" onClick={submitConfirmation} disabled={pending || !selectedSlot}>{pending ? "Confirming…" : "Confirm booking"}</button>}
        </div>
        <p className="form-note">Confirmation creates the calendar event and requests confirmation email. Offer expires {formatTime(expiresAt)}.</p>
        {unknown && (
          <div className="form-message is-error" role="alert">
            <p>{unknown.message}</p>
            <button className="text-link" type="button" onClick={submitConfirmation} disabled={pending}>Check with the same request</button>
          </div>
        )}
        {error && <p className="form-message is-error" role="alert">{error}</p>}
        <button className="text-link" type="button" onClick={editDetails} disabled={Boolean(unknown)}>Edit meeting details</button>
      </div>
    );
  }

  return (
    <form className="meeting-form" onSubmit={submitRequest}>
      <div className="meeting-step-heading">
        <span className="meta-label">Step 01 / meeting request</span>
        <h3>Tell Oussama what you&apos;d like to discuss.</h3>
        <p>Times use your browser&apos;s time zone: <strong>{timeZone}</strong>.</p>
      </div>
      <div className="field-row">
        <label className="field"><span>Full name</span><input required minLength={2} maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" /></label>
        <label className="field"><span>Email</span><input required type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label>
      </div>
      <label className="field"><span>Organization <em>optional</em></span><input maxLength={160} value={organization} onChange={(event) => setOrganization(event.target.value)} autoComplete="organization" /></label>
      <div className="field-row">
        <label className="field"><span>Meeting type</span><select value={meetingType} onChange={(event) => setMeetingType(event.target.value)}><option>Introductory call</option><option>Project collaboration</option><option>Technical discussion</option></select></label>
        <label className="field"><span>Duration</span><select value={duration} onChange={(event) => setDuration(Number(event.target.value))}>{[30, 45, 60, 90].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label>
      </div>
      <label className="field"><span>Purpose</span><textarea required minLength={10} maxLength={2000} rows={3} value={purpose} onChange={(event) => setPurpose(event.target.value)} placeholder="What would you like to cover?" /></label>
      <fieldset className="window-list">
        <legend>Preferred windows</legend>
        {windows.map((window, index) => (
          <div className="window-row" key={index}>
            <label className="field"><span>Date</span><input required type="date" value={window.date} onChange={(event) => updateWindow(index, { date: event.target.value })} /></label>
            <label className="field"><span>From</span><input required type="time" step={900} value={window.start} onChange={(event) => updateWindow(index, { start: event.target.value })} /></label>
            <label className="field"><span>To</span><input required type="time" step={900} value={window.end} onChange={(event) => updateWindow(index, { end: event.target.value })} /></label>
            {windows.length > 1 && <button className="window-remove" type="button" onClick={() => setWindows((current) => current.filter((_, position) => position !== index))} aria-label={`Remove preferred window ${index + 1}`}>×</button>}
          </div>
        ))}
        {windows.length < 3 && <button className="text-link" type="button" onClick={() => setWindows((current) => [...current, defaultWindow()])}>Add another window</button>}
      </fieldset>
      <label className="field"><span>Additional context <em>optional</em></span><textarea maxLength={2000} rows={2} value={additionalInfo} onChange={(event) => setAdditionalInfo(event.target.value)} /></label>
      <label className="consent-field"><input required type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>I agree to share these details to schedule this meeting and receive related confirmation messages.</span></label>
      {error && <p className="form-message is-error" role="alert">{error}</p>}
      <button className="button" type="submit" disabled={pending}>{pending ? "Checking calendar…" : "Request availability"}<span aria-hidden="true">↗</span></button>
      <p className="form-note">No slot is promised until the calendar is checked and you explicitly confirm a time.</p>
      {requestKey && <span className="sr-only">Request reference {requestKey}</span>}
      {confirmKey && <span className="sr-only">Confirmation reference {confirmKey}</span>}
    </form>
  );
}
