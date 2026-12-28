import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | null = null;

export function getAnthropic(): Anthropic | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  if (!client) client = new Anthropic({ apiKey });
  return client;
}

export const AI_MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-6";

// temperature is left undefined (the API's own default, ~1) unless a caller passes one --
// conversational/creative callers (project chat, report narratives) want that natural
// variation, but estimation/extraction callers (e.g. generate-charter's cost figures) should
// pass something low like 0.2 so repeated runs on the same project don't swing wildly.
export async function askClaude(
  system: string,
  user: string,
  maxTokens: number = 1500,
  temperature?: number
): Promise<string> {
  const anthropic = getAnthropic();
  if (!anthropic) {
    return (
      "AI features are not configured yet. Add an ANTHROPIC_API_KEY environment " +
      "variable (Vercel Project Settings -> Environment Variables) to enable AI-generated " +
      "charters, status reports, and the portfolio assistant."
    );
  }
  const msg = await anthropic.messages.create({
    model: AI_MODEL,
    // Headroom: newer models may spend part of the budget on internal reasoning before the
    // visible answer, which truncated long JSON replies at the old limits. Capped to stay
    // within non-streaming limits.
    max_tokens: Math.min(maxTokens * 3, 16000),
    system,
    messages: [{ role: "user", content: user }],
    // temperature is deprecated on current models (the API rejects it), so it is never sent.
  });
  // Newer models can put non-text blocks (e.g. thinking) before the answer, so join every text block
  // rather than assuming the first block is the text.
  return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

export type AskClaudeJSONResult<T> = { data: T | null; error?: string };

// maxTokens defaults generously high (8192) because structured JSON plans (milestones,
// 10-20 tasks with descriptions, team roster, cost breakdowns) can easily exceed the
// smaller limit used for plain-text AI replies, causing the JSON to get cut off mid-output.
export async function askClaudeJSON<T = unknown>(
  system: string,
  user: string,
  maxTokens: number = 8192,
  temperature?: number
): Promise<AskClaudeJSONResult<T>> {
  if (!getAnthropic()) {
    return {
      data: null,
      error:
        "ANTHROPIC_API_KEY is missing from this deployment's environment variables. In Vercel: " +
        "Settings -> Environment Variables -> confirm ANTHROPIC_API_KEY exists AND the 'Production' " +
        "box is checked, then redeploy (env var changes only apply to new deployments, not existing ones).",
    };
  }

  let raw: string;
  try {
    raw = await askClaude(
      system + "\n\nRespond with ONLY valid JSON. No markdown code fences, no commentary, no explanation before or after.",
      user,
      maxTokens,
      temperature
    );
  } catch (err) {
    return {
      data: null,
      error: `The request to the AI model failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const cleaned = raw.trim().replace(/^```(json)?/i, "").replace(/```$/, "").trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  const jsonText = match ? match[0] : cleaned;
  try {
    return { data: JSON.parse(jsonText) as T };
  } catch {
    return {
      data: null,
      error:
        `The AI's plan was too large or got cut off before finishing (${cleaned.length} characters received). ` +
        `Try a shorter, more focused goal description, or click Generate plan again. ` +
        `Start of response: ${cleaned.slice(0, 200)}`,
    };
  }
}
