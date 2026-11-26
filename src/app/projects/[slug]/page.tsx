import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppreciationButton } from "@/components/appreciation-button";
import { SiteFooter } from "@/components/site-footer";
import { getProjectBySlug, portfolio } from "@/config/portfolio";
import { getAppreciationCounts } from "@/server/data";

export const dynamic = "force-dynamic";

const revealDelay = (delay: number) => ({ "--reveal-delay": `${delay}ms` }) as CSSProperties;

type ProjectPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: ProjectPageProps): Promise<Metadata> {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  if (!project) return { title: "Project not found" };

  return {
    title: project.name,
    description: project.summary,
    alternates: { canonical: `/projects/${project.slug}` },
    openGraph: {
      title: project.name,
      description: project.summary,
      type: "article",
      url: `/projects/${project.slug}`,
    },
  };
}

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  if (!project) notFound();

  const projectIndex = portfolio.projects.findIndex((entry) => entry.slug === project.slug);
  const previousProject = portfolio.projects[projectIndex - 1];
  const nextProject = portfolio.projects[projectIndex + 1];
  const appreciationCounts = await getAppreciationCounts().catch((): Record<string, number> => ({}));
  const creativeWorkJsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: project.name,
    description: project.summary,
    author: { "@type": "Person", name: portfolio.name },
    about: project.stack,
    url: `${process.env.APP_URL || "http://localhost:3000"}/projects/${project.slug}`,
  }).replace(/</g, "\\u003c");

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: creativeWorkJsonLd }} />
      <main id="main-content">
        <section className="case-study-hero" aria-labelledby="project-title">
          <div className="container">
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <Link href="/">Portfolio</Link>
              <span aria-hidden="true">/</span>
              <Link href="/#projects">Projects</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{project.name}</span>
            </nav>
            <div className="case-study-hero-grid">
              <div className="case-study-intro">
                <div className="case-study-kicker" data-reveal>
                  <span className="project-category">{project.category}</span>
                  <span className="case-study-count">Case study {String(projectIndex + 1).padStart(2, "0")} / {String(portfolio.projects.length).padStart(2, "0")}</span>
                </div>
                <div className="title-reveal" data-reveal style={revealDelay(40)}>
                  <h1 id="project-title">{project.name}</h1>
                </div>
                <p className="case-study-lead" data-reveal style={revealDelay(100)}>{project.summary}</p>
                <p className="case-study-focus" data-reveal style={revealDelay(140)}><strong>Engineering focus:</strong> {project.problem}</p>
                <div className="hero-actions" data-reveal style={revealDelay(180)}>
                  <Link className="button button-secondary" href="/#projects">All projects <span aria-hidden="true">↖</span></Link>
                  {project.repositoryUrl && <a className="text-link" href={project.repositoryUrl} target="_blank" rel="noreferrer">Source code <span aria-hidden="true">↗</span></a>}
                  {project.liveUrl && <a className="text-link" href={project.liveUrl} target="_blank" rel="noreferrer">Live project <span aria-hidden="true">↗</span></a>}
                </div>
              </div>
              <aside className="project-record" aria-label="Project record" data-reveal style={revealDelay(120)}>
                <span className="meta-label">Project record</span>
                <dl>
                  <div><dt>Discipline</dt><dd>{project.category}</dd></div>
                  <div><dt>Core stack</dt><dd>{project.stack.join(" · ")}</dd></div>
                </dl>
                <AppreciationButton slug={project.slug} initialCount={appreciationCounts[project.slug] ?? 0} />
              </aside>
            </div>
          </div>
        </section>

        <section className="section case-study-body" aria-label={`${project.name} case study`}>
          <div className="container case-study-layout">
            <aside className="case-study-index" data-reveal>
              <span className="meta-label">In this case study</span>
              <ol>
                {project.details.map((detail, index) => (
                  <li key={detail.title}><a href={`#detail-${index + 1}`}><span>{String(index + 1).padStart(2, "0")}</span>{detail.title}</a></li>
                ))}
              </ol>
            </aside>
            <div className="case-study-content">
              {project.details.map((detail, index) => (
                <section className="case-study-section" id={`detail-${index + 1}`} key={detail.title} data-reveal style={revealDelay(Math.min(index * 40, 120))}>
                  <span className="case-study-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                  <h2>{detail.title}</h2>
                  <p>{detail.body}</p>
                  {detail.bullets && (
                    <ul className="case-study-bullets">{detail.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}</ul>
                  )}
                  {index === 0 && project.flow && (
                    <ol className="project-flow" aria-label="Processing workflow">
                      {project.flow.map((step, stepIndex) => (
                        <li key={step}><span>{String(stepIndex + 1).padStart(2, "0")}</span>{step}</li>
                      ))}
                    </ol>
                  )}
                </section>
              ))}
              {project.scopeNote && (
                <aside className="scope-note" data-reveal>
                  <span className="section-kicker">Scope note</span>
                  <p>{project.scopeNote}</p>
                </aside>
              )}
              {project.screenshots && project.screenshots.length > 0 && (
                <div className="screenshot-grid" data-reveal>
                  {project.screenshots.map((screenshot) => (
                    <Image key={screenshot.src} src={screenshot.src} alt={screenshot.alt} width={1200} height={675} sizes="(max-width: 720px) 100vw, 800px" />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {(previousProject || nextProject) && (
          <section className="section section--tint project-pagination-section" aria-label="More projects">
            <div className="container">
              <nav className="project-pagination" aria-label="Project navigation">
                {previousProject ? (
                  <Link href={`/projects/${previousProject.slug}`} className="project-pagination-link is-previous">
                    <span>Previous project</span>
                    <strong>{previousProject.name}</strong>
                  </Link>
                ) : <span />}
                {nextProject && (
                  <Link href={`/projects/${nextProject.slug}`} className="project-pagination-link is-next">
                    <span>Next project</span>
                    <strong>{nextProject.name}</strong>
                  </Link>
                )}
              </nav>
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
