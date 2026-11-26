import { portfolio } from "@/config/portfolio";
import { getClientIp, isSameOrigin, noStoreJson } from "@/lib/http";
import { addProjectAppreciation, getProjectAppreciation } from "@/server/interactions";
import { consumeRateLimit } from "@/server/rate-limit";
import { VISITOR_COOKIE, visitorCookieOptions } from "@/server/visitor";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!portfolio.projects.some((project) => project.slug === slug)) {
    return noStoreJson({ error: "Project not found." }, { status: 404 });
  }

  try {
    const state = await getProjectAppreciation(slug, request);
    return noStoreJson({ total: state.total, appreciated: state.appreciated });
  } catch (error) {
    console.error("Unable to load project appreciation.", error);
    return noStoreJson({ error: "Appreciation count is temporarily unavailable." }, { status: 503 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  const { slug } = await params;
  if (!portfolio.projects.some((project) => project.slug === slug)) {
    return noStoreJson({ error: "Project not found." }, { status: 404 });
  }

  try {
    const rateLimit = await consumeRateLimit(`appreciate:${getClientIp(request)}`, 40, 3600);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many requests. Please try again later." }, { status: 429 });
    }

    const state = await addProjectAppreciation(slug, request);
    const response = noStoreJson({ total: state.total, appreciated: state.appreciated });
    if (state.visitor.token) {
      response.cookies.set(VISITOR_COOKIE, state.visitor.token, visitorCookieOptions);
    }
    return response;
  } catch (error) {
    console.error("Unable to appreciate project.", error);
    return noStoreJson({ error: "Unable to save your appreciation right now." }, { status: 503 });
  }
}
