"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { CurrentBuilding } from "@/config/portfolio";

export function CurrentBuildingForm({ initialValue }: { initialValue: CurrentBuilding }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setSuccess(false);
    const form = event.currentTarget;
    const formData = new FormData(form);

    try {
      const response = await fetch("/api/admin/current-building", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project: formData.get("project"),
          focus: formData.get("focus"),
          learning: formData.get("learning"),
          objective: formData.get("objective"),
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to save current-work details.");
      setSuccess(true);
      setMessage("Current-work details saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save current-work details.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="admin-settings-form" onSubmit={submit}>
      <div className="admin-settings-grid">
        <div className="field">
          <label htmlFor="current-project">Current project</label>
          <input id="current-project" name="project" defaultValue={initialValue.project} maxLength={160} placeholder="Project name" />
        </div>
        <div className="field">
          <label htmlFor="current-focus">Technical focus</label>
          <input id="current-focus" name="focus" defaultValue={initialValue.focus} maxLength={240} placeholder="Current technical focus" />
        </div>
        <div className="field">
          <label htmlFor="current-learning">Learning</label>
          <textarea id="current-learning" name="learning" defaultValue={initialValue.learning} maxLength={240} rows={3} placeholder="What you are learning" />
        </div>
        <div className="field">
          <label htmlFor="current-objective">Engineering objective</label>
          <textarea id="current-objective" name="objective" defaultValue={initialValue.objective} maxLength={300} rows={3} placeholder="Current engineering objective" />
        </div>
      </div>
      <div className="admin-settings-actions">
        <button className="admin-button admin-button-primary" type="submit" disabled={pending}>{pending ? "Saving…" : "Save current work"}</button>
        <p>Leave every field empty to hide this section from the public portfolio.</p>
      </div>
      {message && <p className={`form-message ${success ? "is-success" : "is-error"}`} role="status">{message}</p>}
    </form>
  );
}
