import { kv } from "@vercel/kv";

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (!process.env.KV_REST_API_URL) return null;
  try {
    return (await kv.get<T>(key)) ?? null;
  } catch {
    return null;
  }
}

export async function cacheSet<T>(
  key: string,
  value: T,
  ttlSeconds = 3600,
): Promise<void> {
  if (!process.env.KV_REST_API_URL) return;
  try {
    await kv.set(key, value, { ex: ttlSeconds });
  } catch {
    // KV is best-effort; never block on cache failures.
  }
}
