import "server-only";
import { count, desc, eq, sql } from "drizzle-orm";
import type { CurrentBuilding } from "@/config/portfolio";
import { getDb } from "@/lib/db";
import { contactMessages, projectAppreciations, portfolioSettings, portfolioStars, recommendations } from "@/lib/db/schema";

export async function getApprovedRecommendations(limit = 8) {
  return getDb()
    .select()
    .from(recommendations)
    .where(eq(recommendations.status, "approved"))
    .orderBy(desc(recommendations.createdAt))
    .limit(limit);
}

export async function getAllRecommendations() {
  return getDb().select().from(recommendations).orderBy(desc(recommendations.createdAt)).limit(100);
}

export async function getContactMessages() {
  return getDb().select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(100);
}

export async function getAppreciationCounts() {
  const rows = await getDb()
    .select({ slug: projectAppreciations.projectSlug, count: count() })
    .from(projectAppreciations)
    .groupBy(projectAppreciations.projectSlug);

  return Object.fromEntries(rows.map((row) => [row.slug, row.count]));
}

export async function getCurrentlyBuilding(): Promise<CurrentBuilding | null> {
  const rows = await getDb()
    .select({
      project: portfolioSettings.currentProject,
      focus: portfolioSettings.technicalFocus,
      learning: portfolioSettings.learning,
      objective: portfolioSettings.objective,
    })
    .from(portfolioSettings)
    .where(eq(portfolioSettings.id, 1))
    .limit(1);

  return rows[0] ?? null;
}

export async function saveCurrentlyBuilding(input: CurrentBuilding) {
  const rows = await getDb()
    .insert(portfolioSettings)
    .values({
      id: 1,
      currentProject: input.project,
      technicalFocus: input.focus,
      learning: input.learning,
      objective: input.objective,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: portfolioSettings.id,
      set: {
        currentProject: input.project,
        technicalFocus: input.focus,
        learning: input.learning,
        objective: input.objective,
        updatedAt: new Date(),
      },
    })
    .returning({
      project: portfolioSettings.currentProject,
      focus: portfolioSettings.technicalFocus,
      learning: portfolioSettings.learning,
      objective: portfolioSettings.objective,
    });

  return rows[0];
}

export async function getPortfolioStats() {
  const db = getDb();
  const [starRows, appreciationRows, pendingRows, newMessageRows, projectRows] = await Promise.all([
    db.select({ value: count() }).from(portfolioStars),
    db.select({ value: count() }).from(projectAppreciations),
    db.select({ value: count() }).from(recommendations).where(eq(recommendations.status, "pending")),
    db.select({ value: count() }).from(contactMessages).where(eq(contactMessages.status, "new")),
    db
      .select({ slug: projectAppreciations.projectSlug, value: sql<number>`count(*)::int` })
      .from(projectAppreciations)
      .groupBy(projectAppreciations.projectSlug),
  ]);

  return {
    stars: starRows[0]?.value ?? 0,
    appreciations: appreciationRows[0]?.value ?? 0,
    pendingRecommendations: pendingRows[0]?.value ?? 0,
    newMessages: newMessageRows[0]?.value ?? 0,
    byProject: Object.fromEntries(projectRows.map((row) => [row.slug, row.value])),
  };
}
