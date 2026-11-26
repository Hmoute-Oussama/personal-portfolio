import Link from "next/link";

export default function NotFound() {
  return (
    <main className="container" style={{ paddingBlock: "96px" }}>
      <p className="eyebrow">404</p>
      <h1 style={{ fontSize: "36px", letterSpacing: "-0.04em" }}>This page does not exist.</h1>
      <p className="section-description">The link may be outdated or the address may be incorrect.</p>
      <Link className="button" href="/" style={{ marginTop: "24px" }}>Return home</Link>
    </main>
  );
}
