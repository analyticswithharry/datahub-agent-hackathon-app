export type AgentTask =
  | "discover-data"
  | "summarize-metadata"
  | "draft-sql"
  | "trace-lineage"
  | "generate-notes";

export type ContextAsset = {
  urn: string;
  name: string;
  type: string;
  score?: number;
  description?: string;
  owners?: string[];
  tags?: string[];
  domain?: string;
};

export type AgentResult = {
  task: AgentTask;
  summary: string;
  recommendation: string;
  generatedArtifact: string;
  assets: ContextAsset[];
  connectionMode: string;
  citations: string[];
  notes: string[];
};
