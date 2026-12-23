import { NextRequest, NextResponse } from "next/server";
import { enforceInteractiveAi } from "@/lib/aiGovernance";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { requireProjectAccess } from "@/lib/tenancy";
import { findUnclearTerms, researchMarket } from "@/lib/ideaResearch";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const __gov = await enforceInteractiveAi("ai");
  if (__gov) return __gov;
  const { projectId, focus, clarifications } = await req.json().catch(() => ({}));
  if (!projectId) return NextResponse.json({ error: "projectId is required" }, { status: 400 });
  const user = await requireProjectAccess("CONTRIBUTOR", projectId);
  if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!p) return NextResponse.json({ error: "project not found" }, { status: 404 });
  if (!p.problemStatement?.trim() && !p.proposedSolution?.trim() && !p.description?.trim()) {
    return NextResponse.json({ error: "Describe the problem or solution first so there's something to research." }, { status: 400 });
  }

  const brief = {
    name: p.name, category: p.ideaCategory, problem: p.problemStatement ?? p.description,
    solution: p.proposedSolution, benefits: p.expectedBenefits, existingAnalysis: p.marketAnalysis,
  };
  // Clarified terms arrive as { term: meaning }. Without them, first check the idea for terms
  // the AI can't interpret and ask the user instead of researching the wrong thing.
  const defs = clarifications && typeof clarifications === "object"
    ? Object.entries(clarifications as Record<string, unknown>)
        .filter(([, v]) => typeof v === "string" && v.trim())
        .map(([k, v]) => `- ${k.slice(0, 60)} = ${String(v).trim().slice(0, 200)}`)
        .join("\n")
    : "";
  if (!defs) {
    const unclear = await findUnclearTerms(brief);
    if (unclear.length) return NextResponse.json({ needsClarification: unclear });
  }

  const { data, error } = await researchMarket(
    brief,
    typeof focus === "string" && focus.trim() ? focus.trim().slice(0, 300) : null,
    defs || null,
  );
  if (!data) return NextResponse.json({ error: error ?? "Research failed" }, { status: 502 });

  const now = new Date();
  await db.update(projects).set({ ideaResearch: data, ideaResearchedAt: now }).where(eq(projects.id, projectId));
  return NextResponse.json({ research: data, researchedAt: now.toISOString() });
}
