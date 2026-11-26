import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { AppreciationButton } from "@/components/appreciation-button";
import { ContactForm } from "@/components/contact-form";
import { CopyEmail } from "@/components/copy-email";
import { GithubActivity } from "@/components/github-activity";
import { RecommendationForm } from "@/components/recommendation-form";
import { SiteFooter } from "@/components/site-footer";
import { hasCurrentlyBuilding, hasPublication, portfolio } from "@/config/portfolio";
import { getAppreciationCounts, getApprovedRecommendations, getCurrentlyBuilding } from "@/server/data";

export const dynamic = "force-dynamic";

const revealDelay = (delay: number) => ({ "--reveal-delay": `${delay}ms` }) as CSSProperties;

const sectionHeading = (id: string, number: string, title: string, description?: string) => (
  <div className="section-heading" data-reveal>
    <span className="section-kicker">
      <span>{number}</span>
      <span className="section-kicker-rule" aria-hidden="true" />
      <span>Index</span>
    </span>
    <div className="section-heading-copy">
      <h2 id={id}>{title}</h2>
      {description && <p className="section-description">{description}</p>}
    </div>
  </div>
);

export default async function HomePage() {
  const [recommendations, appreciationCounts, storedBuilding] = await Promise.all([
    getApprovedRecommendations().catch(() => []),
    getAppreciationCounts().catch((): Record<string, number> => ({})),
    getCurrentlyBuilding().catch(() => null),
  ]);
  const currentlyBuilding = storedBuilding ?? portfolio.currentlyBuilding;

  const [firstName, ...remainingName] = portfolio.name.split(/\s+/).filter(Boolean);
  const surname = remainingName.join(" ");
  const hasGithub = Boolean(portfolio.githubUsername || portfolio.githubUrl);
  const hasCertifications = portfolio.certifications.length > 0;
  const showPublication = hasPublication();
  const workExperience = portfolio.experience.filter((entry) => entry.type !== "education");
  const education = portfolio.experience.filter((entry) => entry.type === "education");
  const hasExperience = workExperience.length > 0;
  const hasEducation = education.length > 0;
  let nextSectionNumber = 4 + Number(hasExperience) + Number(hasEducation);
  const nextSection = () => String(nextSectionNumber++).padStart(2, "0");
  const credentialsNumber = hasCertifications ? nextSection() : "";
  const publicationNumber = showPublication ? nextSection() : "";
  const githubNumber = hasGithub ? nextSection() : "";
  const recommendationNumber = nextSection();
  const contactNumber = nextSection();
  const currentEducation = education.find((entry) => !entry.endDate);
  const heroIndex = [
    { number: "01", href: "#about", label: "Profile" },
    { number: "02", href: "#skills", label: "Toolkit" },
    { number: "03", href: "#projects", label: "Selected work" },
    ...(hasExperience ? [{ number: "04", href: "#experience", label: "Experience" }] : []),
    ...(hasEducation ? [{ number: hasExperience ? "05" : "04", href: "#education", label: "Education" }] : []),
    ...(hasCertifications ? [{ number: credentialsNumber, href: "#credentials", label: "Certifications" }] : []),
    ...(showPublication ? [{ number: publicationNumber, href: "#publication", label: "Publication" }] : []),
    ...(hasGithub ? [{ number: githubNumber, href: "#github", label: "GitHub" }] : []),
    { number: recommendationNumber, href: "#recommendations", label: "Recommendations" },
    { number: contactNumber, href: "#contact", label: "Contact" },
  ];
  const personJsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Person",
    name: portfolio.name,
    url: process.env.APP_URL || "http://localhost:3000",
    jobTitle: portfolio.title,
    email: portfolio.email,
    sameAs: [portfolio.githubUrl, portfolio.linkedinUrl].filter(Boolean),
    affiliation: currentEducation
      ? { "@type": "EducationalOrganization", name: currentEducation.organization }
      : undefined,
    knowsAbout: [...portfolio.interests, ...portfolio.skills.map((group) => group.label)],
  }).replace(/</g, "\\u003c");

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: personJsonLd }} />
      <main id="main-content">
        <section className="hero" aria-labelledby="hero-title">
          <div className="container">
            <div className="hero-topline" data-reveal>
              <p className="eyebrow"><span className="eyebrow-mark" aria-hidden="true" />Portfolio / {new Date().getFullYear()}</p>
              <p className="hero-caption">Engineering profile & selected work</p>
            </div>

            <div className="hero-layout">
              <div className="hero-main">
                <div className="title-reveal" data-reveal style={revealDelay(40)}>
                  <h1 id="hero-title" aria-label={portfolio.name}>
                    <span>{firstName}</span>
                    {surname && <em>{surname}</em>}
                  </h1>
                </div>
                <p className="hero-role" data-reveal style={revealDelay(100)}>{portfolio.title}</p>
                <p className="hero-positioning" data-reveal style={revealDelay(130)}>{portfolio.positioning}</p>
                <p className="hero-intro" data-reveal style={revealDelay(160)}>{portfolio.introduction}</p>
                <div className="hero-actions" data-reveal style={revealDelay(220)}>
                  <Link className="button" href="#projects">Explore my work <span aria-hidden="true">↘</span></Link>
                  <Link className="button button-secondary" href="#contact">Contact me <span aria-hidden="true">↗</span></Link>
                  {portfolio.resumeUrl && <a className="text-link" href={portfolio.resumeUrl} download>Download CV <span aria-hidden="true">↓</span></a>}
                  {portfolio.githubUrl && <a className="text-link" href={portfolio.githubUrl} target="_blank" rel="noreferrer">GitHub <span aria-hidden="true">↗</span></a>}
                  {portfolio.linkedinUrl && <a className="text-link" href={portfolio.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn <span aria-hidden="true">↗</span></a>}
                </div>
              </div>

              <aside className="hero-index" aria-label="Portfolio index" data-reveal style={revealDelay(180)}>
                <div className="hero-index-heading">
                  <span className="meta-label">Explore the index</span>
                  <span className="hero-index-count">{String(heroIndex.length).padStart(2, "0")} entries</span>
                </div>
                <nav aria-label="Page sections">
                  {heroIndex.map((item) => (
                    <a key={item.href} href={item.href}>
                      <span>{item.number}</span>
                      <span>{item.label}</span>
                      <span aria-hidden="true">↓</span>
                    </a>
                  ))}
                </nav>
                {currentEducation && (
                  <div className="hero-profile">
                    <div className="meta-block">
                      <span className="meta-label">Current program</span>
                      <span className="meta-value">Engineering Cycle · Computer Science</span>
                    </div>
                    <div className="meta-block">
                      <span className="meta-label">School</span>
                      <span className="meta-value">ENSAH Al Hoceima</span>
                    </div>
                  </div>
                )}
              </aside>
            </div>

            {portfolio.interests.length > 0 && (
              <ul className="interest-list" aria-label="Primary engineering interests">
                {portfolio.interests.map((interest, index) => (
                  <li key={interest} data-reveal style={revealDelay(260 + index * 60)}>
                    <span className="interest-number">{String(index + 1).padStart(2, "0")}</span>
                    <span>{interest}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section id="about" className="section" aria-labelledby="about-title">
          <div className="container">
            {sectionHeading("about-title", "01", "Engineering profile", "A concise view of my background, direction, and working principles.")}
            <div className="about-grid" data-reveal style={revealDelay(80)}>
              <div className="prose">
                {portfolio.about.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              </div>
              <aside className="about-aside">
                <div className="technical-snapshot">
                  <span className="section-kicker">Technical snapshot</span>
                  <dl>
                    <div><dt>Problem solving</dt><dd>{portfolio.leetcode.value} <span>{portfolio.leetcode.label.toLowerCase()}</span></dd></div>
                    {currentEducation && <div><dt>Current program</dt><dd>{currentEducation.title}</dd></div>}
                  </dl>
                </div>
                {portfolio.principles.length > 0 && (
                  <div className="principles">
                    <span className="section-kicker">Working principles</span>
                    <h3>How I make decisions</h3>
                    <ol className="principle-list">
                      {portfolio.principles.map((principle) => <li key={principle}>{principle}</li>)}
                    </ol>
                  </div>
                )}
                {hasCurrentlyBuilding(currentlyBuilding) && (
                  <div className="currently-building" aria-labelledby="building-title">
                    <span className="section-kicker">Currently building</span>
                    <h3 id="building-title">Current focus</h3>
                    <dl className="building-list">
                      {currentlyBuilding.project && <div><dt>Project</dt><dd>{currentlyBuilding.project}</dd></div>}
                      {currentlyBuilding.focus && <div><dt>Technical focus</dt><dd>{currentlyBuilding.focus}</dd></div>}
                      {currentlyBuilding.learning && <div><dt>Learning</dt><dd>{currentlyBuilding.learning}</dd></div>}
                      {currentlyBuilding.objective && <div><dt>Objective</dt><dd>{currentlyBuilding.objective}</dd></div>}
                    </dl>
                  </div>
                )}
              </aside>
            </div>
          </div>
        </section>

        <section id="skills" className="section section--tint" aria-labelledby="skills-title">
          <div className="container">
            {sectionHeading("skills-title", "02", "Technical toolkit", "Technologies grouped by the engineering work they support.")}
            {portfolio.skills.length ? (
              <div className="skills-list" data-reveal style={revealDelay(80)}>
                {portfolio.skills.map((group) => (
                  <div className="skill-row" key={group.label}>
                    <h3>{group.label}</h3>
                    <ul className="skill-items">{group.items.map((item) => <li key={item}>{item}</li>)}</ul>
                  </div>
                ))}
              </div>
            ) : <p className="empty-state" data-reveal>Technical skills have not been published yet.</p>}
            {portfolio.learningInterests.length > 0 && (
              <div className="learning-interests" data-reveal style={revealDelay(120)}>
                <div>
                  <span className="section-kicker">Learning interests</span>
                  <h3>Areas I am exploring</h3>
                </div>
                <div>
                  <p>These are current learning interests, not claims of professional experience or advanced proficiency.</p>
                  <ul>{portfolio.learningInterests.map((interest) => <li key={interest}>{interest}</li>)}</ul>
                </div>
              </div>
            )}
          </div>
        </section>

        <section id="projects" className="section" aria-labelledby="projects-title">
          <div className="container">
            {sectionHeading("projects-title", "03", "Selected projects", "Engineering work across backend systems, infrastructure, desktop applications, AI tooling, security automation, and applied machine learning.")}
            {portfolio.projects.length ? (
              <div className="project-list">
                {portfolio.projects.map((project, index) => (
                  <article className="project-entry" key={project.slug} data-reveal style={revealDelay(Math.min(index * 60, 180))}>
                    <span className="project-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                    <span className="project-arrow" aria-hidden="true">↗</span>
                    <div className="project-main">
                      <span className="project-category">{project.category}</span>
                      <h3><Link href={`/projects/${project.slug}`}>{project.name}</Link></h3>
                      <p className="project-summary">{project.summary}</p>
                      <p className="project-problem"><strong>Engineering focus:</strong> {project.problem}</p>
                      <div className="project-actions">
                        <Link className="text-link" href={`/projects/${project.slug}`}>Read case study <span aria-hidden="true">↗</span></Link>
                        {project.details.length > 0 && (
                          <details className="project-details">
                            <summary>Engineering notes</summary>
                            <div className="project-detail-content">
                              {project.details.map((detail) => (
                                <div key={detail.title}>
                                  <h4>{detail.title}</h4>
                                  <p>{detail.body}</p>
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
                      {project.screenshots && project.screenshots.length > 0 && (
                        <div className="screenshot-grid">
                          {project.screenshots.map((screenshot) => (
                            <Image key={screenshot.src} src={screenshot.src} alt={screenshot.alt} width={1200} height={675} sizes="(max-width: 720px) 100vw, 800px" />
                          ))}
                        </div>
                      )}
                    </div>
                    <aside className="project-rail" aria-label={`${project.name} links and technology stack`}>
                      {(project.repositoryUrl || project.liveUrl) && (
                        <div className="project-links">
                          {project.liveUrl && <a className="text-link" href={project.liveUrl} target="_blank" rel="noreferrer">Live demo <span aria-hidden="true">↗</span></a>}
                          {project.repositoryUrl && <a className="text-link" href={project.repositoryUrl} target="_blank" rel="noreferrer">Source <span aria-hidden="true">↗</span></a>}
                        </div>
                      )}
                      <ul className="stack-list" aria-label={`${project.name} technology stack`}>
                        {project.stack.map((technology) => <li key={technology}>{technology}</li>)}
                      </ul>
                      <AppreciationButton slug={project.slug} initialCount={appreciationCounts[project.slug] ?? 0} />
                    </aside>
                  </article>
                ))}
              </div>
            ) : <p className="empty-state" data-reveal>No selected projects have been published yet.</p>}
          </div>
        </section>

        {hasExperience && (
          <section id="experience" className="section section--tint" aria-labelledby="experience-title">
            <div className="container">
              {sectionHeading("experience-title", "04", "Experience", "Professional experience applying security, automation, and software engineering practice.")}
              <div className="experience-list">
                {workExperience.map((entry, index) => (
                  <article className="experience-entry" key={entry.id} data-reveal style={revealDelay(index * 70)}>
                    <div className="date-label">{entry.dateLabel || `${entry.startDate} — ${entry.endDate || "Present"}`}</div>
                    <div>
                      <h3>{entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">{entry.title} ↗</a> : entry.title}</h3>
                      <p className="organization">{[entry.organization, entry.location].filter(Boolean).join(" · ")}</p>
                      <p className="experience-summary">{entry.summary}</p>
                      {entry.highlights.length > 0 && <ul className="highlight-list">{entry.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>}
                    </div>
                    <span className="experience-type">Experience</span>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {hasEducation && (
          <section id="education" className="section" aria-labelledby="education-title">
            <div className="container">
              {sectionHeading("education-title", hasExperience ? "05" : "04", "Education", "My current academic engineering journey and earlier scientific education.")}
              <div className="experience-list">
                {education.map((entry, index) => (
                  <article className="experience-entry" key={entry.id} data-reveal style={revealDelay(index * 70)}>
                    <div className="date-label">{entry.dateLabel || `${entry.startDate} — ${entry.endDate || "Present"}`}</div>
                    <div>
                      <h3>{entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">{entry.title} ↗</a> : entry.title}</h3>
                      <p className="organization">{[entry.organization, entry.location].filter(Boolean).join(" · ")}</p>
                      <p className="experience-summary">{entry.summary}</p>
                      {entry.highlights.length > 0 && <ul className="highlight-list">{entry.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>}
                    </div>
                    <span className="experience-type">Education</span>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {hasCertifications && (
          <section id="credentials" className="section section--tint" aria-labelledby="credentials-title">
            <div className="container">
              {sectionHeading("credentials-title", credentialsNumber, "Certifications", "Selected certifications across cloud, cybersecurity, AI, Linux, programming, and software engineering.")}
              <div className="certification-list" data-reveal style={revealDelay(80)}>
                {portfolio.certifications.map((group) => (
                  <article className="certification-entry" key={group.issuer}>
                    <h3>{group.issuer}</h3>
                    <ul>
                      {group.credentials.map((credential) => {
                        const metadata = [credential.issued, credential.credentialId && `ID ${credential.credentialId}`].filter(Boolean).join(" · ");
                        return (
                          <li key={credential.title}>
                            {credential.url ? (
                              <a href={credential.url} target="_blank" rel="noreferrer">
                                {credential.title} <span aria-hidden="true">↗</span>
                              </a>
                            ) : credential.title}
                            {metadata && <span className="certification-meta"> {metadata}</span>}
                          </li>
                        );
                      })}
                    </ul>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {showPublication && (
          <section id="publication" className="section" aria-labelledby="publication-title">
            <div className="container">
              {sectionHeading("publication-title", publicationNumber, "Publication", "Verified scientific writing, presented separately from project work.")}
              <article className="publication-entry" data-reveal>
                <span className="project-category">Scientific publication</span>
                <h3><a href={portfolio.publication.url} target="_blank" rel="noreferrer">{portfolio.publication.title} ↗</a></h3>
                <p>{portfolio.publication.authors.join(", ")}</p>
                <p className="publication-meta">{[portfolio.publication.venue, portfolio.publication.year].filter(Boolean).join(" · ")}</p>
                <a className="text-link" href={portfolio.publication.url} target="_blank" rel="noreferrer">Read publication <span aria-hidden="true">↗</span></a>
              </article>
            </div>
          </section>
        )}

        {hasGithub && (
          <section id="github" className="section section--tint" aria-labelledby="github-title">
            <div className="container">
              {sectionHeading("github-title", githubNumber, "GitHub", "Public repository data fetched directly from GitHub, with a direct profile link when the API is unavailable.")}
              <GithubActivity />
            </div>
          </section>
        )}

        <section id="recommendations" className="section" aria-labelledby="recommendations-title">
          <div className="container">
            {sectionHeading("recommendations-title", recommendationNumber, "Recommendations", "Professional notes submitted by visitors and published only after review.")}
            <div className="recommendation-layout" data-reveal style={revealDelay(80)}>
              <div>
                {recommendations.length ? (
                  <div className="recommendation-list">
                    {recommendations.map((recommendation) => (
                      <article className="recommendation" key={recommendation.id}>
                        <blockquote>{recommendation.content}</blockquote>
                        <footer>
                          <span className="recommendation-footer-name">{recommendation.name}</span>
                          {recommendation.title && <span>{recommendation.title}</span>}
                          {recommendation.relationship && <span>· {recommendation.relationship}</span>}
                        </footer>
                      </article>
                    ))}
                  </div>
                ) : <p className="empty-state">No approved recommendations have been published yet.</p>}
              </div>
              <RecommendationForm />
            </div>
          </div>
        </section>

        <section id="contact" className="section section--contact" aria-labelledby="contact-title">
          <div className="container">
            {sectionHeading("contact-title", contactNumber, "Contact", "For opportunities, collaborations, or a thoughtful technical conversation.")}
            <div className="contact-layout" data-reveal style={revealDelay(80)}>
              <div className="contact-copy">
                <h3>Let’s talk systems.</h3>
                <p>Send the context, the constraints, and what you have already tried. I am interested in backend systems, infrastructure, security, automation, and practical AI.</p>
                {portfolio.email && (
                  <div className="email-line">
                    <CopyEmail email={portfolio.email} />
                  </div>
                )}
                <div className="contact-direct">
                  {portfolio.email && <a className="text-link" href={`mailto:${portfolio.email}`}>Open email app <span aria-hidden="true">↗</span></a>}
                  {portfolio.githubUrl && <a className="text-link" href={portfolio.githubUrl} target="_blank" rel="noreferrer">GitHub <span aria-hidden="true">↗</span></a>}
                  {portfolio.linkedinUrl && <a className="text-link" href={portfolio.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn <span aria-hidden="true">↗</span></a>}
                </div>
              </div>
              <ContactForm />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
