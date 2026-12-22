import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { organizations, projects } from "./db/schema";
import { getCurrentUser } from "./auth";
import { logAudit } from "./audit";

/** ON = all AI runs. AUTO_PAUSED = only AI a person clicks for runs; nothing automatic.
 * ALL_PAUSED = no AI features at all. */
export type AiMode = "ON" | "AUTO_PAUSED" | "ALL_PAUSED";
export type AiKind = "interactive" | "automatic";

export const AI_MODES: AiMode[] = ["ON", "AUTO_PAUSED", "ALL_PAUSED"];

export function parseAiMode(v: unknown): AiMode {
  return v === "AUTO_PAUSED" || v === "ALL_PAUSED" ? v : "ON";
}

export function aiAllowed(mode: AiMode, kind: AiKind): boolean {
  if (mode === "ON") return true;
  if (mode === "AUTO_PAUSED") return kind === "interactive";
  return false;
}

export const AI_PAUSED_MESSAGE = "AI features are paused for your organization by an administrator.";

/** Organization-less (internal staff) accounts are never paused. Fails open on a lookup error
 * so a database hiccup never takes AI (or the page) down. */
export async function getOrgAiMode(orgId: string | null | undefined): Promise<AiMode> {
  if (!orgId) return "ON";
  try {
    const [row] = await db.select({ m: organizations.aiMode }).from(organizations).where(eq(organizations.id, orgId));
    return parseAiMode(row?.m);
  } catch {
    return "ON";
  }
}

export async function getProjectOrgId(projectId: string): Promise<string | null> {
  try {
    const [row] = await db.select({ o: projects.organizationId }).from(projects).where(eq(projects.id, projectId));
    return row?.o ?? null;
  } catch {
    return null;
  }
}

/** Guard for click-to-run AI endpoints. Returns a 423 response when the caller's organization
 * has paused all AI; otherwise records the use and returns null. Call first in the handler. */
export async function enforceInteractiveAi(feature: string): Promise<NextResponse | null> {
  const user = await getCurrentUser();
  if (!user?.organizationId) return null;
  const mode = await getOrgAiMode(user.organizationId);
  if (!aiAllowed(mode, "interactive")) {
    await logAudit({ actor: user, action: "ai.blocked", entityType: "ai", entityId: feature, organizationId: user.organizationId, detail: `Blocked: ${feature} (all AI paused)` });
    return NextResponse.json({ error: AI_PAUSED_MESSAGE, paused: true }, { status: 423 });
  }
  await logAudit({ actor: user, action: "ai.used", entityType: "ai", entityId: feature, organizationId: user.organizationId, detail: feature });
  return null;
}

/** For background/automatic AI. Logs either way. */
export async function automaticAiAllowed(orgId: string | null | undefined, feature: string): Promise<boolean> {
  if (!orgId) return true;
  const mode = await getOrgAiMode(orgId);
  const ok = aiAllowed(mode, "automatic");
  await logAudit({ actor: null, action: ok ? "ai.auto_ran" : "ai.auto_skipped", entityType: "ai", entityId: feature, organizationId: orgId, detail: ok ? feature : `Skipped: ${feature} (automatic AI paused)` });
  return ok;
}
