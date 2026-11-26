"use client";

import { useEffect } from "react";

export function MotionController() {
  useEffect(() => {
    const root = document.documentElement;
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(pointer: fine)");
    let revealObserver: IntersectionObserver | null = null;
    let indexObserver: IntersectionObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    let animationFrame = 0;

    const reveal = (element: Element) => {
      element.classList.add("is-visible");
      revealObserver?.unobserve(element);
    };

    const observeReveals = () => {
      document.querySelectorAll("[data-reveal]:not(.is-visible)").forEach((element) => revealObserver?.observe(element));
    };

    const clearActiveIndex = () => {
      document.querySelectorAll(".case-study-index a.is-active").forEach((link) => {
        link.classList.remove("is-active");
        link.removeAttribute("aria-current");
      });
    };

    const observeCaseStudyIndex = () => {
      indexObserver?.disconnect();
      clearActiveIndex();
      if (!("IntersectionObserver" in window)) return;

      const links = Array.from(document.querySelectorAll<HTMLAnchorElement>(".case-study-index a[href^='#detail-']"));
      if (!links.length) return;

      const sections = links
        .map((link) => document.getElementById(link.hash.slice(1)))
        .filter((section): section is HTMLElement => Boolean(section));

      indexObserver = new IntersectionObserver(
        () => {
          const anchor = Math.min(window.innerHeight * 0.28, 260);
          const current = sections.reduce(
            (active, section) => section.getBoundingClientRect().top <= anchor ? section : active,
            sections[0],
          );
          if (!current) return;

          clearActiveIndex();
          const activeLink = links.find((link) => link.hash === `#${current.id}`);
          activeLink?.classList.add("is-active");
          activeLink?.setAttribute("aria-current", "location");
        },
        { rootMargin: "-10% 0px -60% 0px", threshold: 0 },
      );
      sections.forEach((section) => indexObserver?.observe(section));
    };

    const updateProgress = () => {
      const scrollableHeight = root.scrollHeight - window.innerHeight;
      const progress = scrollableHeight > 0 ? Math.min(window.scrollY / scrollableHeight, 1) : 0;
      root.style.setProperty("--scroll-progress", progress.toFixed(4));
      root.classList.toggle("is-scrolled", window.scrollY > 24);
      animationFrame = 0;
    };

    const onScroll = () => {
      if (!animationFrame) animationFrame = window.requestAnimationFrame(updateProgress);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const target = event.target;
      if (!(target instanceof Element)) return;

      const project = target.closest<HTMLElement>(".project-entry");
      if (!project) return;

      const bounds = project.getBoundingClientRect();
      project.style.setProperty("--project-x", `${event.clientX - bounds.left}px`);
      project.style.setProperty("--project-y", `${event.clientY - bounds.top}px`);
    };

    const onPointerOut = (event: PointerEvent) => {
      const target = event.target;
      const relatedTarget = event.relatedTarget;
      if (!(target instanceof Element) || !(relatedTarget instanceof Node)) return;

      const project = target.closest<HTMLElement>(".project-entry");
      if (project && !project.contains(relatedTarget)) {
        project.style.removeProperty("--project-x");
        project.style.removeProperty("--project-y");
      }
    };

    const setupMotion = () => {
      revealObserver?.disconnect();
      indexObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
      clearActiveIndex();

      if (motionPreference.matches || !("IntersectionObserver" in window)) {
        root.classList.remove("motion-ready");
        document.querySelectorAll("[data-reveal]").forEach(reveal);
        observeCaseStudyIndex();
        updateProgress();
      } else {
        revealObserver = new IntersectionObserver(
          (entries) => entries.forEach((entry) => {
            if (entry.isIntersecting) reveal(entry.target);
          }),
          { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
        );
        observeReveals();
        observeCaseStudyIndex();
        root.classList.add("motion-ready");

        updateProgress();
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll);
        if (finePointer.matches) {
          document.addEventListener("pointermove", onPointerMove, { passive: true });
          document.addEventListener("pointerout", onPointerOut, { passive: true });
        }
      }

      mutationObserver = new MutationObserver((records) => {
        if (!records.some((record) => record.addedNodes.length > 0)) return;
        if (revealObserver) observeReveals();
        observeCaseStudyIndex();
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    };

    setupMotion();
    motionPreference.addEventListener("change", setupMotion);

    return () => {
      revealObserver?.disconnect();
      indexObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
      motionPreference.removeEventListener("change", setupMotion);
      root.classList.remove("motion-ready", "is-scrolled");
    };
  }, []);

  return null;
}
