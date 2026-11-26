"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type RecommendationStatus = "pending" | "approved" | "rejected";

export function RecommendationActions({ id, status }: { id: string; status: RecommendationStatus }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function act(action: "approve" | "reject" | "delete") {
    if (action === "delete" && !window.confirm("Delete this recommendation permanently?")) return;
    setPending(true);
    setMessage("");

    try {
      const response = await fetch(`/api/admin/recommendations/${id}`, {
        method: action === "delete" ? "DELETE" : "PATCH",
        headers: action === "delete" ? undefined : { "Content-Type": "application/json" },
        body: action === "delete" ? undefined : JSON.stringify({ action }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to update recommendation.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update recommendation.");
      setPending(false);
    }
  }

  return (
    <div className="admin-actions">
      <button className="admin-button admin-button-primary" type="button" disabled={pending || status === "approved"} onClick={() => act("approve")}>Approve</button>
      <button className="admin-button" type="button" disabled={pending || status === "rejected"} onClick={() => act("reject")}>Reject</button>
      <button className="admin-button admin-button-danger" type="button" disabled={pending} onClick={() => act("delete")}>Delete</button>
      {message && <span className="form-message is-error" role="alert">{message}</span>}
    </div>
  );
}
