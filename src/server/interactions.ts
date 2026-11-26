import "server-only";
import { and, count, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { portfolioStars, projectAppreciations } from "@/lib/db/schema";
import { getVisitor } from "./visitor";

async function getStarCount() {
  const rows = await getDb().select({ value: count() }).from(portfolioStars);
  return rows[0]?.value ?? 0;
}

export async function getStarState(request: Request) {
  const visitor = getVisitor(request);
  const [total, existing] = await Promise.all([
    getStarCount(),
    getDb()
      .select({ id: portfolioStars.id })
      .from(portfolioStars)
      .where(eq(portfolioStars.visitorKey, visitor.key))
      .limit(1),
  ]);
  return { total, starred: existing.length > 0, visitor };
}

export async function addPortfolioStar(request: Request) {
  const visitor = getVisitor(request);
  await getDb()
    .insert(portfolioStars)
    .values({ visitorKey: visitor.key })
    .onConflictDoNothing({ target: portfolioStars.visitorKey });

  return { total: await getStarCount(), starred: true, visitor };
}

export async function getProjectAppreciation(slug: string, request: Request) {
  const visitor = getVisitor(request);
  const [total, existing] = await Promise.all([
    getDb()
      .select({ value: count() })
      .from(projectAppreciations)
      .where(eq(projectAppreciations.projectSlug, slug)),
    getDb()
      .select({ id: projectAppreciations.id })
      .from(projectAppreciations)
      .where(
        and(
          eq(projectAppreciations.projectSlug, slug),
          eq(projectAppreciations.visitorKey, visitor.key),
        ),
      )
      .limit(1),
  ]);

  return { total: total[0]?.value ?? 0, appreciated: existing.length > 0, visitor };
}

export async function addProjectAppreciation(slug: string, request: Request) {
  const visitor = getVisitor(request);
  const inserted = await getDb()
    .insert(projectAppreciations)
    .values({ projectSlug: slug, visitorKey: visitor.key })
    .onConflictDoNothing({ target: [projectAppreciations.projectSlug, projectAppreciations.visitorKey] })
    .returning({ id: projectAppreciations.id });

  const rows = await getDb()
    .select({ value: count() })
    .from(projectAppreciations)
    .where(eq(projectAppreciations.projectSlug, slug));

  return { total: rows[0]?.value ?? 0, appreciated: true, inserted: inserted.length > 0, visitor };
}
