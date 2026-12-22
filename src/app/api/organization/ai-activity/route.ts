import { NextResponse } from "next/server";
import { and, desc, eq, like, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { auditLog } from "@/lib/db/schema";
import { requireRole } from "@/lib/auth";

// Recent AI activity for the caller's own organization: AI used / blocked / automatic runs and
// skips, plus changes to the AI switch itself. SUPER_USER only.
export async function GET() {
  const user = await requireRole("SUPER_USER");
  if (!user || !user.organizationId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const rows = await db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      actorName: auditLog.actorName,
      entityId: auditLog.entityId,
      detail: auditLog.detail,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .where(and(eq(auditLog.organizationId, user.organizationId), or(like(auditLog.action, "ai.%"), like(auditLog.action, "ai_governance.%"))))
    .orderBy(desc(auditLog.createdAt))
    .limit(50);
  return NextResponse.json(rows);
}
