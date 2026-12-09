import { NextResponse } from "next/server";
import { decideBlogProposal } from "@/lib/blogProposalDecision";
import { z } from "zod";
import { authorizeAdminOwner } from "@/lib/adminApiAuth";
import { getAdminDatabase } from "@/lib/firebaseAdmin";
import type { BlogGenerationProposal } from "@/types/blog/BlogGeneration";

export const runtime = "nodejs";
export const maxDuration = 30;

const PROPOSAL_COLLECTION = "blogGenerationProposals";

const decisionSchema = z.object({
  ownerId: z.string().trim().min(1).max(200),
  action: z.enum(["accept", "reject"]),
});

function serializeProposal(
  id: string,
  data: FirebaseFirestore.DocumentData,
): BlogGenerationProposal {
  return {
    ...data,
    id,
    createdAt: new Date(Number(data.createdAt) || 0).toISOString(),
    decidedAt:
      typeof data.decidedAt === "number"
        ? new Date(data.decidedAt).toISOString()
        : undefined,
  } as BlogGenerationProposal;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ proposalId: string }> },
) {
  const { proposalId } = await context.params;
  const ownerId = new URL(request.url).searchParams.get("ownerId")?.trim() || "";
  if (!(await authorizeAdminOwner(request, ownerId))) {
    return NextResponse.json(
      { success: false, error: "Nicht autorisiert" },
      { status: 401 },
    );
  }
  const document = await getAdminDatabase()
    .collection(PROPOSAL_COLLECTION)
    .doc(proposalId)
    .get();
  if (!document.exists || document.get("ownerId") !== ownerId) {
    return NextResponse.json(
      { success: false, error: "Blogvorschlag nicht gefunden" },
      { status: 404 },
    );
  }
  return NextResponse.json({
    success: true,
    proposal: serializeProposal(document.id, document.data()!),
  });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ proposalId: string }> },
) {
  const { proposalId } = await context.params;
  try {
    const input = decisionSchema.parse(await request.json());
    if (!(await authorizeAdminOwner(request, input.ownerId))) {
      return NextResponse.json(
        { success: false, error: "Nicht autorisiert" },
        { status: 401 },
      );
    }
    const result = await decideBlogProposal({ ownerId: input.ownerId, proposalId, action: input.action });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Blog generation decision failed", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof z.ZodError
            ? "Ungültige Entscheidung"
            : error instanceof Error
              ? error.message
              : "Die Entscheidung konnte nicht gespeichert werden.",
      },
      { status: error instanceof z.ZodError ? 400 : 409 },
    );
  }
}
