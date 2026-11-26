import { redirect } from "next/navigation";
import { ContactActions } from "@/components/contact-actions";
import { CurrentBuildingForm } from "@/components/current-building-form";
import { RecommendationActions } from "@/components/recommendation-actions";
import { portfolio } from "@/config/portfolio";
import { isAdmin } from "@/server/auth";
import { getAllRecommendations, getContactMessages, getCurrentlyBuilding, getPortfolioStats } from "@/server/data";

export const dynamic = "force-dynamic";

const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

export default async function AdminPage() {
  if (!(await isAdmin())) redirect("/admin/login");

  const [recommendations, messages, stats, storedBuilding] = await Promise.all([
    getAllRecommendations(),
    getContactMessages(),
    getPortfolioStats(),
    getCurrentlyBuilding().catch(() => null),
  ]);
  const currentBuilding = storedBuilding ?? portfolio.currentlyBuilding;

  return (
    <>
      <div className="admin-page-heading">
        <div><span className="section-kicker">Overview</span><h1>Portfolio administration</h1></div>
        <p>Recommendations and interaction statistics are stored in PostgreSQL.</p>
      </div>

      <section className="admin-stats" aria-label="Portfolio statistics">
        <div><strong>{stats.stars}</strong><span>Portfolio stars</span></div>
        <div><strong>{stats.appreciations}</strong><span>Project appreciations</span></div>
        <div><strong>{stats.pendingRecommendations}</strong><span>Pending recommendations</span></div>
        <div><strong>{stats.newMessages}</strong><span>New messages</span></div>
      </section>

      <section className="admin-section" aria-labelledby="admin-current-work-title">
        <div className="admin-section-heading"><h2 id="admin-current-work-title">Currently building</h2><span>Public section</span></div>
        <CurrentBuildingForm initialValue={currentBuilding} />
      </section>

      <section className="admin-section" aria-labelledby="admin-recommendations-title">
        <div className="admin-section-heading"><h2 id="admin-recommendations-title">Recommendations</h2><span>{recommendations.length} shown</span></div>
        {recommendations.length ? (
          <div className="admin-list">
            {recommendations.map((recommendation) => (
              <article className="admin-list-item" key={recommendation.id}>
                <div className="admin-item-meta">
                  <span className={`status-badge status-${recommendation.status}`}>{recommendation.status}</span>
                  <span>{dateFormatter.format(recommendation.createdAt)}</span>
                </div>
                <p className="admin-recommendation-content">{recommendation.content}</p>
                <div className="admin-author"><strong>{recommendation.name}</strong>{recommendation.title && <span>{recommendation.title}</span>}{recommendation.relationship && <span>{recommendation.relationship}</span>}</div>
                <RecommendationActions id={recommendation.id} status={recommendation.status} />
              </article>
            ))}
          </div>
        ) : <p className="empty-state">No recommendations have been submitted.</p>}
      </section>

      <section className="admin-section" aria-labelledby="admin-messages-title">
        <div className="admin-section-heading"><h2 id="admin-messages-title">Contact messages</h2><span>{messages.length} shown</span></div>
        {messages.length ? (
          <div className="admin-list">
            {messages.map((message) => (
              <article className="admin-list-item" key={message.id}>
                <div className="admin-item-meta">
                  <span className={`status-badge status-${message.status}`}>{message.status}</span>
                  <span>{dateFormatter.format(message.createdAt)}</span>
                  <span>Delivery: {message.deliveryStatus}</span>
                </div>
                <h3>{message.subject}</h3>
                <div className="admin-author"><strong>{message.name}</strong><a href={`mailto:${message.email}`}>{message.email}</a></div>
                <p className="admin-message-content">{message.message}</p>
                <ContactActions id={message.id} status={message.status} />
              </article>
            ))}
          </div>
        ) : <p className="empty-state">No contact messages have been stored.</p>}
      </section>

      <section className="admin-section" aria-labelledby="admin-project-stats-title">
        <div className="admin-section-heading"><h2 id="admin-project-stats-title">Project appreciation</h2></div>
        {Object.keys(stats.byProject).length ? (
          <div className="admin-project-stats">{Object.entries(stats.byProject).map(([slug, count]) => <div key={slug}><span>{slug}</span><strong>{count}</strong></div>)}</div>
        ) : <p className="empty-state">No project appreciations have been recorded.</p>}
      </section>
    </>
  );
}
