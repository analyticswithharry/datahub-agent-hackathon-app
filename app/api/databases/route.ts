import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    {
      ok: false,
      error: "Database overview is muted in this build.",
    },
    { status: 410 },
  );
}
