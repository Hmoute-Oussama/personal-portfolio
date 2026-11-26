"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { hasPublication, portfolio } from "@/config/portfolio";

const navigation = [
  { id: "about", href: "/#about", label: "About" },
  { id: "projects", href: "/#projects", label: "Projects" },
  { id: "skills", href: "/#skills", label: "Skills" },
  ...(portfolio.experience.some((entry) => entry.type !== "education")
    ? [{ id: "experience", href: "/#experience", label: "Experience" }]
    : []),
  { id: "education", href: "/#education", label: "Education" },
  ...(portfolio.certifications.length ? [{ id: "credentials", href: "/#credentials", label: "Credentials" }] : []),
  ...(hasPublication() ? [{ id: "publication", href: "/#publication", label: "Publication" }] : []),
  { id: "contact", href: "/#contact", label: "Contact" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("");
  const pathname = usePathname();

  useEffect(() => {
    if (pathname !== "/" || !("IntersectionObserver" in window)) return;

    let observer: IntersectionObserver | null = null;

    const observeSections = () => {
      observer?.disconnect();
      const sections = navigation
        .map((item) => document.getElementById(item.id))
        .filter((section): section is HTMLElement => Boolean(section));
      if (!sections.length) return;

      observer = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
          if (visible) setActiveSection(visible.target.id);
        },
        { rootMargin: "-18% 0px -68% 0px", threshold: 0 },
      );
      sections.forEach((section) => observer?.observe(section));
    };

    observeSections();
    const mutationObserver = new MutationObserver(observeSections);
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer?.disconnect();
      mutationObserver.disconnect();
    };
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (pathname.startsWith("/admin")) return null;

  return (
    <header className="site-header">
      <div className="scroll-progress" aria-hidden="true" />
      <div className="container header-inner">
        <Link className="brand" href="/" aria-label={`${portfolio.name}, home`}>
          <span className="brand-mark" aria-hidden="true">{portfolio.monogram}</span>
          <span className="brand-copy">
            <span className="brand-name">{portfolio.name}</span>
            <span className="brand-role">{portfolio.shortTitle}</span>
          </span>
        </Link>

        <button
          className={`menu-button ${open ? "is-open" : ""}`}
          type="button"
          aria-expanded={open}
          aria-controls="primary-navigation"
          aria-label={open ? "Close navigation" : "Open navigation"}
          onClick={() => setOpen((value) => !value)}
        >
          <span>{open ? "Close" : "Menu"}</span>
          <span className="menu-icon" aria-hidden="true"><span /><span /></span>
        </button>

        <nav id="primary-navigation" className={`primary-navigation ${open ? "is-open" : ""}`} aria-label="Primary navigation">
          <div className="nav-links">
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={pathname === "/" && activeSection === item.id ? "is-active" : ""}
                aria-current={pathname === "/" && activeSection === item.id ? "location" : undefined}
                onClick={() => setOpen(false)}
              >
                {item.label}
              </Link>
            ))}
          </div>
          {(portfolio.githubUrl || portfolio.linkedinUrl) && (
            <div className="nav-social">
              {portfolio.githubUrl && (
                <a href={portfolio.githubUrl} target="_blank" rel="noreferrer">GitHub <span aria-hidden="true">↗</span></a>
              )}
              {portfolio.linkedinUrl && (
                <a href={portfolio.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn <span aria-hidden="true">↗</span></a>
              )}
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
