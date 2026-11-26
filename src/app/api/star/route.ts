import { getClientIp, isSameOrigin, noStoreJson } from "@/lib/http";
import { addPortfolioStar, getStarState } from "@/server/interactions";
import { consumeRateLimit } from "@/server/rate-limit";
import { VISITOR_COOKIE, visitorCookieOptions } from "@/server/visitor";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const state = await getStarState(request);
    return noStoreJson({ total: state.total, starred: state.starred });
  } catch (error) {
    console.error("Unable to load portfolio stars.", error);
    return noStoreJson({ error: "Star count is temporarily unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return noStoreJson({ error: "Invalid request origin." }, { status: 403 });
  }

  try {
    const rateLimit = await consumeRateLimit(`star:${getClientIp(request)}`, 30, 3600);
    if (!rateLimit.allowed) {
      return noStoreJson({ error: "Too many requests. Please try again later." }, { status: 429 });
    }

    const state = await addPortfolioStar(request);
    const response = noStoreJson({ total: state.total, starred: state.starred });
    if (state.visitor.token) {
      response.cookies.set(VISITOR_COOKIE, state.visitor.token, visitorCookieOptions);
    }
    return response;
  } catch (error) {
    console.error("Unable to add portfolio star.", error);
    return noStoreJson({ error: "Unable to save your star right now." }, { status: 503 });
  }
}
