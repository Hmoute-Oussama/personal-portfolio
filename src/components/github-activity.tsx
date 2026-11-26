"use client";

import { useEffect, useState } from "react";
import { portfolio } from "@/config/portfolio";

type GithubData = {
  configured: boolean;
  unavailable?: boolean;
  profile?: { url: string; publicRepositories: number };
  selectedStars?: number;
  languages?: string[];
  repositories?: { name: string; description: string | null; url: string; language: string | null; stars: number }[];
};

function AnimatedNumber({ value }: { value: number }) {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    let animationFrame = 0;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || value === 0) {
      animationFrame = window.requestAnimationFrame(() => setDisplayValue(value));
      return () => window.cancelAnimationFrame(animationFrame);
    }

    const startedAt = performance.now();
    const duration = 900;

    const update = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(value * eased));
      if (progress < 1) animationFrame = window.requestAnimationFrame(update);
    };

    animationFrame = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [value]);

  return <>{displayValue.toLocaleString()}</>;
}

export function GithubActivity() {
  const [data, setData] = useState<GithubData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/github", { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  if (failed || data?.unavailable) {
    return <p className="loading-line">GitHub activity is temporarily unavailable. <a href={portfolio.githubUrl || `https://github.com/${portfolio.githubUsername}`} target="_blank" rel="noreferrer">Visit GitHub directly.</a></p>;
  }

  if (!data) return <p className="loading-line" role="status">Loading GitHub activity…</p>;
  if (!data.configured) return null;

  return (
    <>
      <div className="github-summary" data-reveal>
        <div className="github-stat">
          <strong><AnimatedNumber value={data.profile?.publicRepositories ?? 0} /></strong>
          <span>Public repositories</span>
        </div>
        <div className="github-stat">
          <strong><AnimatedNumber value={data.selectedStars ?? 0} /></strong>
          <span>Stars on selected repos</span>
        </div>
        <div className="github-stat">
          <strong><AnimatedNumber value={data.languages?.length ?? 0} /></strong>
          <span>Languages in recent repos</span>
        </div>
      </div>
      <div className="repository-list" data-reveal>
        {data.repositories?.map((repository) => (
          <div className="repository-row" key={repository.url}>
            <div>
              <a href={repository.url} target="_blank" rel="noreferrer">{repository.name} <span aria-hidden="true">↗</span></a>
              {repository.description && <div className="repository-meta">{repository.description}</div>}
            </div>
            <div className="repository-meta">{[repository.language, repository.stars ? `${repository.stars} ★` : null].filter(Boolean).join(" · ") || "Recently updated"}</div>
          </div>
        ))}
      </div>
    </>
  );
}
