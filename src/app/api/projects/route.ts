import { NextRequest, NextResponse } from "next/server";
import { automaticAiAllowed } from "@/lib/aiGovernance";
import { db } from "@/lib/db";
import { projects, projectMembers, stakeholders } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getAllProjectsWithMetrics } from "@/lib/portfolio";
import { requireRole } from "@/lib/auth";
import { checkPlanLimit } from "@/lib/billing";
import { draftBusinessCase } from "@/lib/businessCaseDraft";

export async function GET() {
  const _authUser = await requireRole("VIEWER");
  if (!_authUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const data = await getAllProjectsWithMetrics(_authUser);
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const _authUser = await requireRole("CONTRIBUTOR");
  if (!_authUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json();
  if (!body.name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  // Client-company projects only -- internal-only projects (organizationId null) aren't tied
  // to any billing plan, so there's nothing to cap.
  if (_authUser.organizationId) {
    const projectCheck = await checkPlanLimit(_authUser.organizationId, "project");
    if (!projectCheck.allowed) {
      return NextResponse.json(
        { error: `Your ${projectCheck.planName} plan is limited to ${projectCheck.limit} active projects. Upgrade in Billing, or close an existing project, to add another.` },
        { status: 402 }
      );
    }
  }

  // If a structured sponsor (stakeholder) was picked, denormalize their name into the plain
  // `sponsor` text column too — same reasoning as the PATCH route: every existing consumer
  // reads `sponsor` as text.
  let sponsorName: string | null = body.sponsor ?? null;
  if (body.sponsorStakeholderId) {
    const [stakeholder] = await db.select({ name: stakeholders.name }).from(stakeholders).where(eq(stakeholders.id, body.sponsorStakeholderId));
    if (stakeholder) sponsorName = stakeholder.name;
  }

  const [created] = await db
    .insert(projects)
    .values({
      name: body.name,
      // A client-company user (SUPER_USER, or any project-scoped role) can only ever create
      // a project for their own organization — never unassigned or another company's.
      organizationId: _authUser.organizationId ?? null,
      description: body.description ?? null,
      sponsor: sponsorName,
      sponsorStakeholderId: body.sponsorStakeholderId || null,
      projectManager: body.projectManager ?? null,
      stage: body.stage ?? "INCEPTION",
      priority: body.priority ?? "MEDIUM",
      country: body.country ?? null,
      stateProvince: body.stateProvince ?? null,
      program: body.program ?? null,
      problemStatement: body.problemStatement ?? null,
      proposedSolution: body.proposedSolution ?? null,
      expectedBenefits: body.expectedBenefits ?? null,
      ideationNotes: body.ideationNotes ?? null,
      // Neither project-creation form (independent "New Project" or the Ideation-intent one)
      // actually has an Idea Type field to fill in, so this was always landing on null --
      // which the Inception & Ideation tab then flags with a red-outlined <select> stuck on
      // its disabled placeholder option plus an amber "Set an idea type" warning, on every
      // single new project, whether or not it came from the Ideation flow. Defaulting to
      // "OPPORTUNITY" (the more common case, and freely editable afterward) means a freshly
      // created project doesn't look broken/unfinished the moment you open it.
      ideaType: body.ideaType === "OPPORTUNITY" || body.ideaType === "PROBLEM" ? body.ideaType : "OPPORTUNITY",
      // What kind of thing this idea is -- optional at creation (defaults to unset, treated
      // as software by the Feasibility/Architecture prompts until someone sets it in Idea &
      // Alignment), never guessed at server-side.
      ideaCategory: ["SOFTWARE", "HARDWARE_PHYSICAL", "SERVICE", "OTHER"].includes(body.ideaCategory) ? body.ideaCategory : null,
      hasSoftwareComponent: Boolean(body.hasSoftwareComponent),
      // How this project will actually be executed (Waterfall/Scrum/Hybrid) and whether its
      // reports use PRINCE2 terminology — both pickable at creation time now so a from-scratch
      // project doesn't silently default to Waterfall/Standard and require a later fix-up on
      // the Tasks tab before the first AI plan is generated. Falls back to the column defaults
      // (WATERFALL/STANDARD) for any value outside the known enum options.
      ...(["WATERFALL", "SCRUM", "HYBRID"].includes(body.executionMethodology) ? { executionMethodology: body.executionMethodology } : {}),
      ...(["STANDARD", "PRINCE2"].includes(body.terminologyMode) ? { terminologyMode: body.terminologyMode } : {}),
    })
    .returning();

  // PM/CONTRIBUTOR/VIEWER visibility is membership-based (project scope) — without this,
  // the person who just created the project couldn't see their own creation. ADMIN/SUPER_USER
  // don't need it (scope already covers them), but adding it is harmless either way.
  await db.insert(projectMembers).values({ projectId: created.id, userId: _authUser.id });

  // Auto-draft a first-pass Business Case the moment an idea is created with enough to reason
  // about (a problem statement or proposed solution) -- so the Business Case sub-tab isn't
  // empty the first time anyone opens it. Best-effort: awaited so the response already reflects
  // it when it succeeds fast, but a failure or slow AI response never blocks project creation
  // itself -- the tab's own "Regenerate" button covers that case, and future edits (feasibility,
  // pricing) are expected to prompt a manual regenerate anyway for a richer draft.
  let responseProject = created;
  if ((created.problemStatement?.trim() || created.proposedSolution?.trim()) && (await automaticAiAllowed(created.organizationId, "auto-business-case-draft"))) {
    try {
      const { data } = await draftBusinessCase(created);
      if (data) {
        const [updated] = await db
          .update(projects)
          .set({ ...data, updatedAt: new Date() })
          .where(eq(projects.id, created.id))
          .returning();
        if (updated) responseProject = updated;
      }
    } catch {
      // Non-fatal — the project is already created; the Business Case tab's own Generate
      // button is the fallback.
    }
  }

  return NextResponse.json(responseProject, { status: 201 });
}
