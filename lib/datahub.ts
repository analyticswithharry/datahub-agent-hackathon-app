import type { ContextAsset } from "@/lib/types";
import { SAMPLE_ASSETS, SAMPLE_LINEAGE } from "@/lib/sample-context";
import {
  hasMcpConfigured,
  mcpGetDatasetDetails,
  mcpSearchDatasets,
} from "@/lib/mcp";
import {
  getLocalDatasetByUrn,
  searchLocalDatasets,
} from "@/lib/local-datasets";

const DEFAULT_SEARCH_COUNT = 5;
const GRAPHQL_TIMEOUT_MS = 12000;

type GraphQlError = {
  message?: string;
  path?: string[];
  extensions?: {
    code?: number;
    type?: string;
    classification?: string;
  };
};

type GraphQlSearchResponse = {
  data?: {
    search?: {
      total?: number;
      searchResults?: Array<{
        entity?: {
          urn?: string;
          type?: string;
          name?: string;
        };
      }>;
    };
    dataset?: {
      urn?: string;
      properties?: {
        name?: string;
      };
    };
  };
  errors?: GraphQlError[];
};

function connectionMode(): string {
  return process.env.DATAHUB_MODE?.trim() || "mock";
}

function graphQlUrl(): string | null {
  const raw = process.env.DATAHUB_GRAPHQL_URL?.trim();
  if (!raw) return null;

  if (/\/api\/graphql\/?$/i.test(raw)) {
    return raw.replace(/\/$/, "");
  }

  if (/\/gms\/?$/i.test(raw)) {
    return raw.replace(/\/gms\/?$/i, "/api/graphql");
  }

  return raw.replace(/\/$/, "") + "/api/graphql";
}

function authHeaders(): Record<string, string> {
  const token = process.env.DATAHUB_GMS_TOKEN?.trim();
  const actorUrn = process.env.DATAHUB_ACTOR_URN?.trim();

  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(actorUrn ? { "X-DataHub-Actor": actorUrn } : {}),
  };
}

function fallbackAssets(query: string): ContextAsset[] {
  const local = searchLocalDatasets(query);
  if (local.length > 0) {
    return local;
  }
  const scored = scoreAssets(query);
  return scored.length > 0 ? scored : SAMPLE_ASSETS;
}

function formatGraphQlError(errors: GraphQlError[]): string {
  return errors
    .map((error) => {
      const code = error.extensions?.type || error.extensions?.code;
      const path = error.path?.length ? ` at ${error.path.join(".")}` : "";
      return `${code ? `[${code}] ` : ""}${error.message || "GraphQL error"}${path}`;
    })
    .join("; ");
}

async function executeGraphQl<TData>(params: {
  query: string;
  variables: Record<string, unknown>;
}): Promise<TData> {
  const url = graphQlUrl();
  if (!url) {
    throw new Error("DATAHUB_GRAPHQL_URL is not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GRAPHQL_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders(),
      },
      body: JSON.stringify({
        query: params.query,
        variables: params.variables,
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    const payload = (await response.json()) as GraphQlSearchResponse;

    if (!response.ok) {
      const message = payload.errors?.length
        ? formatGraphQlError(payload.errors)
        : `HTTP ${response.status} from DataHub GraphQL`;
      throw new Error(message);
    }

    if (payload.errors?.length) {
      throw new Error(formatGraphQlError(payload.errors));
    }

    if (!payload.data) {
      throw new Error("DataHub GraphQL returned no data.");
    }

    return payload.data as TData;
  } finally {
    clearTimeout(timeout);
  }
}

function scoreAssets(query: string): ContextAsset[] {
  const q = query.toLowerCase();
  return SAMPLE_ASSETS.filter((asset) => {
    const haystack = [
      asset.name,
      asset.description,
      asset.domain,
      ...(asset.tags || []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return (
      q === "*" ||
      haystack.includes(q) ||
      q.split(/\s+/).some((term) => haystack.includes(term))
    );
  });
}

export async function searchDatasets(query: string): Promise<ContextAsset[]> {
  if (connectionMode() !== "live") {
    return fallbackAssets(query);
  }

  if (hasMcpConfigured()) {
    try {
      const mcpAssets = await mcpSearchDatasets(query);
      if (mcpAssets.length > 0) {
        return mcpAssets;
      }
    } catch (error) {
      console.warn("DataHub MCP search fallback:", error);
    }
  }

  if (!graphQlUrl()) {
    return fallbackAssets(query);
  }

  try {
    const data = await executeGraphQl<
      NonNullable<GraphQlSearchResponse["data"]>
    >({
      query: `
        query SearchDatasets($query: String!) {
          search(input: { type: DATASET, query: $query, start: 0, count: ${DEFAULT_SEARCH_COUNT} }) {
            total
            searchResults {
              entity {
                urn
                type
                ... on Dataset {
                  name
                }
              }
            }
          }
        }
      `,
      variables: { query },
    });

    const results = data.search?.searchResults || [];

    const assets = results
      .map((result, index) => {
        const entity = result.entity;
        if (!entity?.urn) return null;
        return {
          urn: entity.urn,
          name: entity.name || entity.urn,
          type: entity.type || "dataset",
          score: 100 - index * 8,
        } satisfies ContextAsset;
      })
      .filter(Boolean) as ContextAsset[];

    return assets.length > 0 ? assets : fallbackAssets(query);
  } catch (error) {
    console.warn("DataHub GraphQL search fallback:", error);
    return fallbackAssets(query);
  }
}

export async function getDatasetDetails(
  urn: string,
): Promise<ContextAsset | null> {
  if (connectionMode() !== "live") {
    return (
      getLocalDatasetByUrn(urn) ||
      SAMPLE_ASSETS.find((asset) => asset.urn === urn) ||
      null
    );
  }

  if (hasMcpConfigured()) {
    try {
      const details = await mcpGetDatasetDetails(urn);
      if (details) {
        return details;
      }
    } catch (error) {
      console.warn("DataHub MCP details fallback:", error);
    }
  }

  if (!graphQlUrl()) {
    return (
      getLocalDatasetByUrn(urn) ||
      SAMPLE_ASSETS.find((asset) => asset.urn === urn) ||
      null
    );
  }

  try {
    const data = await executeGraphQl<
      NonNullable<GraphQlSearchResponse["data"]>
    >({
      query: `
        query DatasetDetails($urn: String!) {
          dataset(urn: $urn) {
            urn
            properties {
              name
            }
          }
        }
      `,
      variables: { urn },
    });

    const dataset = data.dataset;
    if (!dataset?.urn) return null;

    return {
      urn: dataset.urn,
      name: dataset.properties?.name || dataset.urn,
      type: "dataset",
    };
  } catch (error) {
    console.warn("DataHub GraphQL details fallback:", error);
    return (
      getLocalDatasetByUrn(urn) ||
      SAMPLE_ASSETS.find((asset) => asset.urn === urn) ||
      null
    );
  }
}

export function getLineagePath(name: string): string[] {
  return (
    SAMPLE_LINEAGE[name] || [
      "upstream.source_table",
      name,
      "downstream.consumer_report",
    ]
  );
}

export function getConnectionStatus() {
  const mode = connectionMode();
  const hasGraphql = Boolean(graphQlUrl());
  const hasMcp = hasMcpConfigured();
  const hasToken = Boolean(process.env.DATAHUB_GMS_TOKEN?.trim());

  return {
    mode,
    live: mode === "live" && (hasGraphql || hasMcp),
    configured: hasGraphql || hasMcp || hasToken,
    graphQlUrl: graphQlUrl(),
    mcpUrl: process.env.DATAHUB_MCP_URL?.trim() || null,
    hasToken,
  };
}
