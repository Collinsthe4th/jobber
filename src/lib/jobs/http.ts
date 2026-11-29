import { SourceError } from "./types.ts";

const USER_AGENT = `JobberBot/0.1 (+${process.env.NEXT_PUBLIC_SITE_URL ?? "https://github.com/Collinsthe4th/jobber"})`;

export interface FetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** Retries once after a 429 or 5xx response. */
  retry?: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchText(source: string, url: string, opts: FetchOptions = {}): Promise<string> {
  const { timeoutMs = 15_000, headers = {}, retry = true } = opts;
  for (let attempt = 0; attempt < (retry ? 2 : 1); attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json, text/html;q=0.9", ...headers },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch (err) {
      const reason = err instanceof Error && err.name === "TimeoutError" ? "timed out" : "could not be reached";
      if (attempt === 0 && retry) {
        await sleep(1000);
        continue;
      }
      throw new SourceError(source, `${source} ${reason}`);
    }
    if (res.ok) return res.text();
    if ((res.status === 429 || res.status >= 500) && attempt === 0 && retry) {
      const wait = Math.min(Number(res.headers.get("retry-after") ?? 2) * 1000, 10_000);
      await sleep(Number.isFinite(wait) ? wait : 2000);
      continue;
    }
    const hint =
      res.status === 403 || res.status === 401
        ? "refused automated access"
        : res.status === 429
          ? "is rate limiting requests, try again later"
          : res.status === 404
            ? "returned not found (check the company board name)"
            : `returned HTTP ${res.status}`;
    throw new SourceError(source, `${source} ${hint}`, res.status);
  }
  throw new SourceError(source, `${source} failed after retrying`);
}

export async function fetchJson<T>(source: string, url: string, opts: FetchOptions = {}): Promise<T> {
  const text = await fetchText(source, url, opts);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new SourceError(source, `${source} did not return valid JSON`);
  }
}
