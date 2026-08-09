import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  void request;
  return NextResponse.json(
    {
      ok: false,
      error: "Chart preview is muted in this build.",
    },
    { status: 410 },
  );
}
