import { noStoreJson } from "@/lib/http";
import { getGithubOverview } from "@/server/github";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getGithubOverview();
    return noStoreJson(data);
  } catch (error) {
    console.error("Unable to load GitHub data.", error);
    return noStoreJson({ configured: true, unavailable: true });
  }
}
