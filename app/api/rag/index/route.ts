import { NextResponse } from "next/server";
import { buildRagIndex, getRagStatus } from "@/lib/rag";

export async function GET() {
  return NextResponse.json({ ok: true, status: getRagStatus() });
}

export async function POST() {
  try {
    const result = buildRagIndex();
    return NextResponse.json({ ok: true, index: result, status: getRagStatus() });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Failed to build RAG index.",
      },
      { status: 500 },
    );
  }
}
