"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="container" style={{ paddingBlock: "96px" }}>
      <p className="eyebrow">Something went wrong</p>
      <h1 style={{ fontSize: "36px", letterSpacing: "-0.04em" }}>The page could not be loaded.</h1>
      <p className="section-description">Please try again. If the problem continues, use the contact section when it becomes available.</p>
      <button className="button" type="button" onClick={reset} style={{ marginTop: "24px" }}>Try again</button>
    </main>
  );
}
