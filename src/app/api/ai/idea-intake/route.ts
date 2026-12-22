import { NextRequest, NextResponse } from "next/server";
import { enforceInteractiveAi } from "@/lib/aiGovernance";
import { AI_MODEL, getAnthropic } from "@/lib/ai";
import { requireRole } from "@/lib/auth";
import { sanitizeIntakeFields } from "@/lib/ideaEvaluation";

export const maxDuration = 60;

type Msg = { role: "user" | "assistant"; content: string };

// Conversational drafting for the New Idea form. The model asks short clarifying questions when
// the description is thin, then proposes the form fields. Nothing is saved here -- the client
// applies the draft to the (still editable) form.
export async function POST(req: NextRequest) {
  const __gov = await enforceInteractiveAi("ai");
  if (__gov) return __gov;
  const user = await requireRole("CONTRIBUTOR");
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const messages: Msg[] = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m: Msg) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-12)
    .map((m: Msg) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "A user message is required" }, { status: 400 });
  }
  const anthropic = getAnthropic();
  if (!anthropic) return NextResponse.json({ error: "AI is not configured (missing ANTHROPIC_API_KEY)." }, { status: 503 });

  const system = `You are an experienced product strategist helping someone capture a new idea. Be warm, brief and concrete.
Conversation rules:
- If the first description is very thin (no clear problem or no clear audience), ask at most 3 short clarifying questions in "reply" and set "fields" to {}.
  Useful questions: who has this problem, how do they cope today, what would success look like.
- Otherwise (or once they've answered), draft the idea. Use ONLY what the user said plus clearly sensible inference. Never invent facts, numbers or named customers.
  Put anything you assumed in "assumptions" so the user can confirm it.
- When the user asks to change something, return the full updated "fields".
Reply with ONLY JSON: {"reply":"1-3 short sentences or the questions","fields":{"name":"short name","description":"1-2 sentences","problemStatement":"1-3 sentences",
"proposedSolution":"1-3 sentences","expectedBenefits":"1-3 sentences, may use short lines","ideaCategory":"SOFTWARE|HARDWARE_PHYSICAL|SERVICE|OTHER","priority":"LOW|MEDIUM|HIGH|CRITICAL","ideationNotes":"optional"},
"assumptions":["short assumptions you made"]}`;

  try {
    const msg = await anthropic.messages.create({ model: AI_MODEL, max_tokens: 1500, system, messages, temperature: 0.4 });
    const block = msg.content[0];
    const raw = block && block.type === "text" ? block.text : "";
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        const parsed = JSON.parse(m[0]) as { reply?: unknown; fields?: unknown; assumptions?: unknown };
        const fields = sanitizeIntakeFields(parsed.fields);
        const assumptions = Array.isArray(parsed.assumptions) ? parsed.assumptions.filter((a): a is string => typeof a === "string" && !!a.trim()).slice(0, 5).map((a) => a.trim().slice(0, 200)) : [];
        const reply = typeof parsed.reply === "string" && parsed.reply.trim() ? parsed.reply.trim() : Object.keys(fields).length ? "Here's a draft — review it and apply it to the form." : "Could you tell me a little more about the idea?";
        return NextResponse.json({ reply, fields, assumptions });
      } catch { /* fall through */ }
    }
    return NextResponse.json({ reply: raw.trim() || "I couldn't draft that — try describing the idea in a sentence or two.", fields: {}, assumptions: [] });
  } catch (err) {
    return NextResponse.json({ error: `AI request failed: ${err instanceof Error ? err.message : String(err)}` }, { status: 502 });
  }
}
