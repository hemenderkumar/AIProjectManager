import { NextRequest, NextResponse } from "next/server";
import { getProjectDetail } from "@/lib/portfolio";
import { requireProjectAccess } from "@/lib/tenancy";
import { isDownloadBlocked, getCurrentUser } from "@/lib/auth";
import { generateIdeaDeck } from "@/lib/ideaDeck";
import { generateIdeaDeckPdf } from "@/lib/ideaDeckPdf";
import { buildIdeaDeckInput } from "@/lib/ideaDeckInput";

// The Idea Evaluation deck (Executa pitch-deck style). Only reads what's already saved -- it
// never calls the AI itself, so it's fast and always reflects exactly what the hub shows.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getCurrentUser())) return NextResponse.json({ error: "Your session has expired — log in again and retry." }, { status: 401 });
  const user = await requireProjectAccess("VIEWER", id);
  if (!user) return NextResponse.json({ error: "You don't have access to this project." }, { status: 403 });
  if (await isDownloadBlocked(user.id)) {
    return NextResponse.json({ error: "Your account is pending admin approval. Downloads unlock once an admin confirms your registration." }, { status: 403 });
  }
  const detail = await getProjectDetail(id);
  if (!detail) return NextResponse.json({ error: "not found" }, { status: 404 });
  const p = detail.project;

  const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "idea";
  if (new URL(req.url).searchParams.get("format") === "pdf") {
    const pdf = await generateIdeaDeckPdf(buildIdeaDeckInput(detail));
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${slug}-evaluation-deck.pdf"`,
        "Content-Length": String(pdf.length),
      },
    });
  }
  const buffer = await generateIdeaDeck(buildIdeaDeckInput(detail));
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="${slug}-evaluation-deck.pptx"`,
      "Content-Length": String(buffer.length),
    },
  });
}
