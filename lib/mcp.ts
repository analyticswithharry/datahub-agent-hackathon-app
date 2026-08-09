import type { ContextAsset } from "@/lib/types";

const MCP_TIMEOUT_MS = 12000;
const DEFAULT_PROTOCOL_VERSION = "2024-11-05";

type RpcResponse<T = unknown> = {
  jsonrpc?: string;
  id?: string | number | null;
  result?: T;
  error?: {
    code?: number;
    message?: string;
    data?: unknown;
  };
};

type ToolCallResult = {
  content?: Array<{ type?: string; text?: string }>;
  structuredContent?: unknown;
};

let mcpSessionId: string | null = null;
let initInFlight: Promise<void> | null = null;

function getMcpUrl(): string | null {
  const raw = process.env.DATAHUB_MCP_URL?.trim();
  if (!raw) return null;

  if (/\/mcp\/?$/i.test(raw)) {
    return raw.replace(/\/$/, "");
  }

  return raw.replace(/\/$/, "") + "/mcp";
}

function getMcpHeaders(): Record<string, string> {
  const token = process.env.DATAHUB_GMS_TOKEN?.trim();
  const actorUrn = process.env.DATAHUB_ACTOR_URN?.trim();

  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(actorUrn ? { "X-DataHub-Actor": actorUrn } : {}),
  };
}

function extractJsonFromSseLikeBody(raw: string): unknown {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const dataLines = lines
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);

  const candidate =
    dataLines.length > 0 ? dataLines[dataLines.length - 1] : raw;
  return JSON.parse(candidate);
}

async function postRpc<T = unknown>(params: {
  method: string;
  rpcParams?: Record<string, unknown>;
  requiresSession?: boolean;
}): Promise<T> {
  const url = getMcpUrl();
  if (!url) {
    throw new Error("DATAHUB_MCP_URL is not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MCP_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(params.requiresSession && mcpSessionId
          ? { "Mcp-Session-Id": mcpSessionId }
          : {}),
        ...getMcpHeaders(),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        method: params.method,
        params: params.rpcParams ?? {},
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    const sessionHeader = response.headers.get("mcp-session-id");
    if (sessionHeader) {
      mcpSessionId = sessionHeader;
    }

    const rawText = await response.text();
    let payload: RpcResponse<T>;

    try {
      payload = JSON.parse(rawText) as RpcResponse<T>;
    } catch {
      payload = extractJsonFromSseLikeBody(rawText) as RpcResponse<T>;
    }

    if (!response.ok) {
      const message =
        payload.error?.message || `HTTP ${response.status} from MCP`;
      throw new Error(message);
    }

    if (payload.error) {
      throw new Error(payload.error.message || "MCP tool call failed.");
    }

    return payload.result as T;
  } finally {
    clearTimeout(timeout);
  }
}

async function ensureInitialized(): Promise<void> {
  if (mcpSessionId) return;
  if (initInFlight) {
    await initInFlight;
    return;
  }

  initInFlight = (async () => {
    const result = await postRpc<Record<string, unknown>>({
      method: "initialize",
      rpcParams: {
        protocolVersion: DEFAULT_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: {
          name: "datahub-context-pilot",
          version: "0.1.0",
        },
      },
      requiresSession: false,
    });

    if (!result) {
      throw new Error("MCP initialize returned no result.");
    }

    try {
      await postRpc({ method: "notifications/initialized", rpcParams: {} });
    } catch {
      // Some servers may not require this notification in stateless HTTP mode.
    }
  })();

  try {
    await initInFlight;
  } finally {
    initInFlight = null;
  }
}

function normalizeToolPayload(result: ToolCallResult | unknown): unknown {
  if (!result || typeof result !== "object") return null;

  const typed = result as ToolCallResult;
  if (typed.structuredContent !== undefined) {
    return typed.structuredContent;
  }

  if (Array.isArray(typed.content)) {
    const text = typed.content
      .filter((item) => item?.type === "text" && typeof item.text === "string")
      .map((item) => item.text as string)
      .join("\n")
      .trim();

    if (!text) return null;

    try {
      return JSON.parse(text);
    } catch {
      return { text };
    }
  }

  return result;
}

function collectEntityCandidates(payload: unknown): Array<{
  urn?: string;
  name?: string;
  type?: string;
}> {
  const out: Array<{ urn?: string; name?: string; type?: string }> = [];

  function walk(node: unknown) {
    if (!node || typeof node !== "object") return;

    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }

    const obj = node as Record<string, unknown>;
    const urn = typeof obj.urn === "string" ? obj.urn : undefined;
    const type = typeof obj.type === "string" ? obj.type : undefined;

    const nameCandidates = [
      obj.name,
      (obj.properties as Record<string, unknown> | undefined)?.name,
      (obj.entity as Record<string, unknown> | undefined)?.name,
      (obj.dataset as Record<string, unknown> | undefined)?.name,
    ];

    const name = nameCandidates.find((value) => typeof value === "string") as
      | string
      | undefined;

    if (urn) {
      out.push({ urn, name, type });
    }

    Object.values(obj).forEach(walk);
  }

  walk(payload);
  return out;
}

export function hasMcpConfigured(): boolean {
  return Boolean(getMcpUrl());
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  await ensureInitialized();
  const result = await postRpc<ToolCallResult>({
    method: "tools/call",
    rpcParams: { name, arguments: args },
    requiresSession: true,
  });
  return normalizeToolPayload(result);
}

export async function mcpSearchDatasets(
  query: string,
): Promise<ContextAsset[]> {
  const payload = await callTool("search", { query });
  const candidates = collectEntityCandidates(payload)
    .filter((item) => item.urn)
    .slice(0, 25);

  const seen = new Set<string>();
  const assets: ContextAsset[] = [];

  for (const candidate of candidates) {
    const urn = candidate.urn as string;
    if (seen.has(urn)) continue;
    seen.add(urn);

    assets.push({
      urn,
      name: candidate.name || urn,
      type: candidate.type || "dataset",
      score: Math.max(1, 100 - assets.length * 5),
    });
  }

  return assets;
}

export async function mcpGetDatasetDetails(
  urn: string,
): Promise<ContextAsset | null> {
  const argumentVariants: Array<Record<string, unknown>> = [
    { urns: [urn] },
    { entity_urns: [urn] },
    { urn },
  ];

  for (const args of argumentVariants) {
    try {
      const payload = await callTool("get_entities", args);
      const candidates = collectEntityCandidates(payload);
      const exact = candidates.find((candidate) => candidate.urn === urn);
      const match = exact || candidates[0];
      if (match?.urn) {
        return {
          urn: match.urn,
          name: match.name || match.urn,
          type: match.type || "dataset",
        };
      }
    } catch {
      // Try next argument shape.
    }
  }

  return null;
}
