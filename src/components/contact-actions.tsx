"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type ContactStatus = "new" | "read" | "archived";

export function ContactActions({ id, status }: { id: string; status: ContactStatus }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function act(action: ContactStatus | "delete") {
    if (action === "delete" && !window.confirm("Delete this message permanently?")) return;
    setPending(true);
    setMessage("");

    try {
      const response = await fetch(`/api/admin/contact/${id}`, {
        method: action === "delete" ? "DELETE" : "PATCH",
        headers: action === "delete" ? undefined : { "Content-Type": "application/json" },
        body: action === "delete" ? undefined : JSON.stringify({ status: action }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to update message.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update message.");
      setPending(false);
    }
  }

  return (
    <div className="admin-actions">
      <button className="admin-button admin-button-primary" type="button" disabled={pending || status === "read"} onClick={() => act("read")}>Mark read</button>
      <button className="admin-button" type="button" disabled={pending || status === "archived"} onClick={() => act("archived")}>Archive</button>
      <button className="admin-button admin-button-danger" type="button" disabled={pending} onClick={() => act("delete")}>Delete</button>
      {message && <span className="form-message is-error" role="alert">{message}</span>}
    </div>
  );
}
