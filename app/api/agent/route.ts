import { NextResponse } from "next/server";
import { runAgent } from "@/lib/agent";
import type { AgentTask } from "@/lib/types";

const VALID_TASKS: AgentTask[] = [
  "discover-data",
  "summarize-metadata",
  "draft-sql",
  "trace-lineage",
  "generate-notes",
];

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      task?: AgentTask;
      question?: string;
      query?: string;
    };
    const task =
      body.task && VALID_TASKS.includes(body.task)
        ? body.task
        : "discover-data";
    const question =
      body.question?.trim() ||
      body.query?.trim() ||
      "Find the best governed dataset for revenue reporting.";

    const result = await runAgent({ task, question });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
