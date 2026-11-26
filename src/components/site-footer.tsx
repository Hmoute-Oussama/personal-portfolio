import Link from "next/link";
import { portfolio } from "@/config/portfolio";
import { StarButton } from "./star-button";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div>
          <p className="footer-note">© {new Date().getFullYear()} {portfolio.name}</p>
          <p className="footer-note">Set in Newsreader & Space Grotesk. Built with Next.js.</p>
        </div>
        <div className="actions">
          {portfolio.githubUrl && <a className="text-link" href={portfolio.githubUrl} target="_blank" rel="noreferrer">GitHub ↗</a>}
          {portfolio.linkedinUrl && <a className="text-link" href={portfolio.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn ↗</a>}
          <Link className="text-link" href="/#main-content">Back to top ↑</Link>
          <StarButton />
        </div>
      </div>
    </footer>
  );
}
