import { generateText } from "@/lib/llm";
import {
  getConnectionStatus,
  getDatasetDetails,
  getLineagePath,
  searchDatasets,
} from "@/lib/datahub";
import { makeRagContextBlock } from "@/lib/rag";
import { SAMPLE_ASSETS } from "@/lib/sample-context";
import type { AgentResult, AgentTask, ContextAsset } from "@/lib/types";

function artifactForTask(
  task: AgentTask,
  assets: ContextAsset[],
  question: string,
  lineage: string[],
): string {
  const top = assets[0];
  const datasetName = top?.name || "unknown_dataset";

  switch (task) {
    case "draft-sql":
      return `SELECT\n  date_trunc('day', event_timestamp) AS day,\n  COUNT(*) AS records\nFROM ${datasetName}\nWHERE event_timestamp >= CURRENT_DATE - INTERVAL '30 days'\nGROUP BY 1\nORDER BY 1 DESC;`;
    case "trace-lineage":
      return [
        `Lineage path for ${datasetName}:`,
        ...lineage.map((step, index) => `${index + 1}. ${step}`),
      ].join("\n");
    case "generate-notes":
      return [
        `# Review notes for ${datasetName}`,
        `- Keep the dataset certified and documented.`,
        `- Confirm downstream dashboards still point to this canonical source.`,
        `- Record ownership and any sensitive-field caveats in DataHub.`,
      ].join("\n");
    case "summarize-metadata":
    case "discover-data":
    default:
      return [
        `# Metadata summary for ${datasetName}`,
        `- Query intent: ${question}`,
        `- Best match: ${datasetName}`,
        `- Next action: validate schema, owners, and certified status in DataHub before generating outputs.`,
      ].join("\n");
  }
}

function fallbackResult(
  task: AgentTask,
  question: string,
  assets: ContextAsset[],
): AgentResult {
  const top = assets[0] || SAMPLE_ASSETS[0];
  const lineage = getLineagePath(top?.name || "unknown_dataset");

  return {
    task,
    summary: `I found ${assets.length} likely asset(s) related to your request using the local DataHub context bundle.`,
    recommendation: `Use ${top?.name || "the top match"} as the grounding source, then review owners, tags, and lineage before publishing changes.`,
    generatedArtifact: artifactForTask(
      task,
      assets.length > 0 ? assets : SAMPLE_ASSETS,
      question,
      lineage,
    ),
    assets: assets.length > 0 ? assets : SAMPLE_ASSETS,
    connectionMode: getConnectionStatus().live
      ? "live-datahub"
      : "local-sample-context",
    citations: [top?.urn || SAMPLE_ASSETS[0].urn],
    notes: [
      "No LLM credentials were configured, so this response was synthesized locally.",
      "Set DATAHUB_MODE=live and DATAHUB_GRAPHQL_URL to use a real DataHub workspace.",
    ],
  };
}

export async function runAgent(input: {
  task: AgentTask;
  question: string;
}): Promise<AgentResult> {
  const assets = await searchDatasets(input.question);
  const top = assets[0];
  const details = top?.urn ? await getDatasetDetails(top.urn) : null;
  const lineage = getLineagePath(
    details?.name || top?.name || "unknown_dataset",
  );
  const rag = makeRagContextBlock(input.question, 6);

  const system = `You are DataHub ContextPilot, a metadata-aware RAG assistant for hackathon demos.\nAlways ground answers in the provided DataHub context and retrieved local context chunks.\nKeep outputs concise, actionable, and suitable for a README or demo screen.\nWhen context is insufficient, say what is missing and avoid making up facts.`;
  const user = [
    `Task: ${input.task}`,
    `Question: ${input.question}`,
    `Assets: ${JSON.stringify(assets, null, 2)}`,
    `Lineage: ${JSON.stringify(lineage, null, 2)}`,
    `Dataset details: ${JSON.stringify(details, null, 2)}`,
    `Retrieved context chunks:\n${rag.contextText || "No retrieved chunks."}`,
    `Create one summary, one recommendation, and one artifact the user could save to a repo.`,
  ].join("\n\n");

  const llmResponse = await generateText({ system, user });
  if (!llmResponse) {
    const fallback = fallbackResult(input.task, input.question, assets);
    return {
      ...fallback,
      notes: [
        ...fallback.notes,
        rag.sources.length > 0
          ? `RAG sources used: ${rag.sources.join(", ")}`
          : "RAG did not find strong local chunk matches.",
      ],
      citations: [...new Set([...fallback.citations, ...rag.sources])],
    };
  }

  const artifact = artifactForTask(
    input.task,
    assets.length > 0 ? assets : SAMPLE_ASSETS,
    input.question,
    lineage,
  );

  return {
    task: input.task,
    summary: llmResponse.split("\n")[0] || llmResponse,
    recommendation: llmResponse,
    generatedArtifact: artifact,
    assets: assets.length > 0 ? assets : SAMPLE_ASSETS,
    connectionMode: getConnectionStatus().live
      ? "live-datahub"
      : "local-sample-context",
    citations: [
      ...new Set([...assets.map((asset) => asset.urn), ...rag.sources]),
    ],
    notes: [
      details
        ? `Top asset details resolved for ${details.name}.`
        : "Using search results only.",
      rag.sources.length > 0
        ? `RAG retrieved context from ${rag.sources.length} source file(s).`
        : "RAG retrieval returned no strong chunk matches for this question.",
      getConnectionStatus().live
        ? "Live DataHub integration is enabled (MCP and/or GraphQL)."
        : "Running on sample context until you provide live DataHub credentials.",
    ],
  };
}
