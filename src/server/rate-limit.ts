import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
};

export async function consumeRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const result = await getDb().execute(sql`
    insert into rate_limits (key, window_start, count)
    values (${key}, now(), 1)
    on conflict (key) do update set
      window_start = case
        when rate_limits.window_start < now() - (${windowSeconds} * interval '1 second')
        then now()
        else rate_limits.window_start
      end,
      count = case
        when rate_limits.window_start < now() - (${windowSeconds} * interval '1 second')
        then 1
        else rate_limits.count + 1
      end
    returning count
  `);

  const count = Number(result.rows[0]?.count || 0);
  return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
}
