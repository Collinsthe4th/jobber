import "server-only";

/**
 * A small wrapper over free AI APIs. It tries each configured provider in order and moves
 * to the next one when a provider fails or hits its free quota. No paid plan is needed:
 * Gemini, Groq and OpenRouter all offer free API keys with daily limits.
 */

export type ProviderName = "gemini" | "groq" | "openrouter";

interface Provider {
  name: ProviderName;
  configured: () => boolean;
  complete: (system: string, user: string) => Promise<string>;
}

const TIMEOUT_MS = 60_000;

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new AiError(`HTTP ${res.status}: ${text.slice(0, 300)}`, res.status);
  }
  return res.json();
}

export class AiError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "AiError";
    this.status = status;
  }
}

const gemini: Provider = {
  name: "gemini",
  configured: () => !!process.env.GEMINI_API_KEY,
  async complete(system, user) {
    const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
    const data = (await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { "x-goog-api-key": process.env.GEMINI_API_KEY! },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.3, responseMimeType: "application/json" },
      },
    )) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new AiError("Gemini returned an empty response");
    return text;
  },
};

function openAiCompatible(name: ProviderName, url: string, keyEnv: string, modelEnv: string, defaultModel: string, jsonMode: boolean): Provider {
  return {
    name,
    configured: () => !!process.env[keyEnv],
    async complete(system, user) {
      const data = (await postJson(
        url,
        { Authorization: `Bearer ${process.env[keyEnv]}`, "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL ?? "", "X-Title": "Jobber" },
        {
          model: process.env[modelEnv] || defaultModel,
          temperature: 0.3,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        },
      )) as { choices?: { message?: { content?: string } }[] };
      const text = data.choices?.[0]?.message?.content ?? "";
      if (!text) throw new AiError(`${name} returned an empty response`);
      return text;
    },
  };
}

const groq = openAiCompatible("groq", "https://api.groq.com/openai/v1/chat/completions", "GROQ_API_KEY", "GROQ_MODEL", "llama-3.3-70b-versatile", true);
const openrouter = openAiCompatible(
  "openrouter",
  "https://openrouter.ai/api/v1/chat/completions",
  "OPENROUTER_API_KEY",
  "OPENROUTER_MODEL",
  "meta-llama/llama-3.3-70b-instruct:free",
  false,
);

const ALL: Record<ProviderName, Provider> = { gemini, groq, openrouter };

function providers(): Provider[] {
  const order = (process.env.AI_PROVIDER_ORDER || "gemini,groq,openrouter")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is ProviderName => s in ALL);
  return order.map((n) => ALL[n]).filter((p) => p.configured());
}

export function aiAvailable(): boolean {
  return providers().length > 0;
}

/** Pulls a JSON object out of a model reply, even when it is wrapped in a code fence or prose. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
    throw new AiError("The AI reply was not valid JSON");
  }
}

export interface JsonResult<T> {
  data: T;
  provider: ProviderName;
}

/**
 * Asks the first working provider for JSON and checks it with `parse`. When a provider fails
 * (quota, outage or bad JSON) the next one is tried. Throws when none succeed.
 */
export async function generateJson<T>(system: string, user: string, parse: (value: unknown) => T): Promise<JsonResult<T>> {
  const list = providers();
  if (list.length === 0) throw new AiError("No AI provider is configured");
  const errors: string[] = [];
  for (const p of list) {
    try {
      const text = await p.complete(system, user);
      return { data: parse(extractJson(text)), provider: p.name };
    } catch (err) {
      errors.push(`${p.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new AiError(`All AI providers failed. ${errors.join(" | ")}`);
}
