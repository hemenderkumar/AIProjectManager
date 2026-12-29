// Client-side helper: re-run every AI step of the Idea Evaluation hub in order, ignoring what
// already exists. Used after the idea text changes. The drafted "ask" is only filled when empty,
// so anything a person wrote there is never overwritten; AI cost lines are replaced but
// hand-entered ones are kept (the cost route already does that).
export type UnclearTerm = { term: string; question: string; guesses: string[] };
export type RegenResult =
  | { ok: true }
  | { ok: false; error: string; needsClarification?: UnclearTerm[] };

async function post(url: string, body: object) {
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
async function errOf(r: Response, fallback: string) {
  return ((await r.json().catch(() => ({}))) as { error?: string })?.error ?? fallback;
}

export async function regenerateIdeaPackage(
  projectId: string,
  hasAsk: boolean,
  onStep: (label: string) => void,
): Promise<RegenResult> {
  try {
    onStep("Re-running market research…");
    const r1 = await post("/api/ai/idea-research", { projectId });
    const d1 = await r1.json().catch(() => ({}));
    if (!r1.ok) return { ok: false, error: d1?.error ?? "Market research failed" };
    if (d1?.needsClarification) {
      return { ok: false, error: "Market research needs your help with a few terms.", needsClarification: d1.needsClarification };
    }

    onStep("Re-estimating costs…");
    const r2 = await post("/api/ai/idea-cost", { projectId });
    if (!r2.ok) return { ok: false, error: await errOf(r2, "Cost estimate failed") };

    onStep("Re-planning savings, partnerships and projections…");
    const r3 = await post("/api/ai/idea-plan", { projectId });
    if (!r3.ok) return { ok: false, error: await errOf(r3, "Plan generation failed") };

    if (!hasAsk) {
      onStep("Drafting the ask…");
      const r4 = await post("/api/ai/idea-ask", { projectId });
      const d4 = await r4.json().catch(() => ({}));
      if (!r4.ok) return { ok: false, error: d4?.error ?? "Drafting the ask failed" };
      const save = await fetch(`/api/projects/${projectId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d4.ask) });
      if (!save.ok) return { ok: false, error: "Couldn't save the drafted ask" };
    }

    onStep("Re-making the recommendation…");
    const r5 = await post("/api/ai/idea-recommend", { projectId });
    if (!r5.ok) return { ok: false, error: await errOf(r5, "Recommendation failed") };
    return { ok: true };
  } catch {
    return { ok: false, error: "Couldn't reach the server — try again." };
  }
}
