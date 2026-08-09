"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentResult, AgentTask } from "@/lib/types";

const TASKS: { id: AgentTask; label: string; description: string }[] = [
  {
    id: "discover-data",
    label: "Discover trusted data",
    description:
      "Find the most relevant governed dataset for a business question.",
  },
  {
    id: "summarize-metadata",
    label: "Summarize metadata",
    description: "Explain owners, tags, and dataset context in one view.",
  },
  {
    id: "draft-sql",
    label: "Draft SQL",
    description: "Generate a starter query grounded in the selected context.",
  },
  {
    id: "trace-lineage",
    label: "Trace lineage",
    description: "Show upstream and downstream context for a dataset.",
  },
  {
    id: "generate-notes",
    label: "Generate handoff notes",
    description: "Produce a README-ready note or review summary.",
  },
];

const SAMPLE_QUESTION =
  "Which certified dataset should I use for revenue reporting, and can you draft a query?";

const QUICK_PROMPTS = [
  "Find the canonical revenue dataset and summarize its metadata.",
  "Trace lineage for finance.revenue_daily and show downstream impact.",
  "Draft SQL for last 30 days of orders grouped by day.",
  "Generate handoff notes for analytics engineering review.",
];

const initialResult: AgentResult = {
  task: "discover-data",
  summary: "No request has been run yet.",
  recommendation:
    "Choose a task and ask a DataHub question to get a grounded response.",
  generatedArtifact: "Your generated artifact will appear here.",
  assets: [],
  connectionMode: "mock",
  citations: [],
  notes: [
    "This submission-ready prototype is wired for DataHub GraphQL and optional BYO LLM.",
  ],
};

export default function HomePage() {
  const [question, setQuestion] = useState(SAMPLE_QUESTION);
  const [task, setTask] = useState<AgentTask>("discover-data");
  const [result, setResult] = useState<AgentResult>(initialResult);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyLabel, setCopyLabel] = useState("Copy artifact");
  const [actionNote, setActionNote] = useState<string | null>(null);
  const [ragStatus, setRagStatus] = useState<{
    ready: boolean;
    builtAt: string | null;
    chunkCount: number;
  }>({ ready: false, builtAt: null, chunkCount: 0 });
  const [ragLoading, setRagLoading] = useState(false);
  const messagesRef = useRef<HTMLDivElement | null>(null);

  const selectedTask = useMemo(
    () => TASKS.find((item) => item.id === task),
    [task],
  );

  useEffect(() => {
    if (!messagesRef.current) return;
    messagesRef.current.scrollTo({
      top: messagesRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [result]);

  useEffect(() => {
    if (copyLabel === "Copy artifact") return;
    const timer = setTimeout(() => setCopyLabel("Copy artifact"), 1800);
    return () => clearTimeout(timer);
  }, [copyLabel]);

  useEffect(() => {
    if (!actionNote) return;
    const timer = setTimeout(() => setActionNote(null), 2200);
    return () => clearTimeout(timer);
  }, [actionNote]);

  useEffect(() => {
    void refreshRagStatus();
  }, []);

  async function refreshRagStatus() {
    try {
      const response = await fetch("/api/rag/index", { cache: "no-store" });
      const payload = (await response.json()) as {
        status?: {
          ready?: boolean;
          builtAt?: string | null;
          chunkCount?: number;
        };
      };
      setRagStatus({
        ready: Boolean(payload.status?.ready),
        builtAt: payload.status?.builtAt || null,
        chunkCount: payload.status?.chunkCount || 0,
      });
    } catch {
      setRagStatus({ ready: false, builtAt: null, chunkCount: 0 });
    }
  }

  async function buildRagIndex() {
    setRagLoading(true);
    try {
      const response = await fetch("/api/rag/index", { method: "POST" });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        status?: {
          ready?: boolean;
          builtAt?: string | null;
          chunkCount?: number;
        };
      };
      if (!response.ok || payload.ok === false) {
        throw new Error(payload.error || "Failed to build RAG index");
      }
      setRagStatus({
        ready: Boolean(payload.status?.ready),
        builtAt: payload.status?.builtAt || null,
        chunkCount: payload.status?.chunkCount || 0,
      });
      setActionNote(
        "RAG index built. Your next question will use chunk retrieval.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to build RAG index",
      );
    } finally {
      setRagLoading(false);
    }
  }

  async function runAnalysis(
    nextQuestion: string = question,
    nextTask: AgentTask = task,
  ) {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: nextQuestion, task: nextTask }),
      });

      const payload = (await response.json()) as AgentResult & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || "Something went wrong");
      }

      setResult(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }

  async function copyArtifact() {
    try {
      await navigator.clipboard.writeText(result.generatedArtifact || "");
      setCopyLabel("Copied");
    } catch {
      setCopyLabel("Copy failed");
    }
  }

  function applyPrompt(prompt: string) {
    setQuestion(prompt);
    setActionNote("Prompt applied. Click Run agent when ready.");
  }

  function applySample() {
    setQuestion(SAMPLE_QUESTION);
    setTask("draft-sql");
    setActionNote("Sample loaded with Draft SQL task. Click Run agent.");
  }

  function resetWorkspace() {
    setQuestion("");
    setTask("discover-data");
    setResult(initialResult);
    setError(null);
    setActionNote("Workspace reset.");
  }

  return (
    <main className="neo-root">
      <div className="neo-shell">
        <aside className="neo-sidebar">
          <div className="neo-brand">ContextPilot Agent</div>
          <p className="neo-subtitle">
            DataHub-grounded assistant for metadata, lineage, SQL, and handoff
            notes.
          </p>

          <div className="neo-block">
            <p className="neo-label">Agent task</p>
            <div className="neo-task-list">
              {TASKS.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setTask(item.id)}
                  className={`neo-task-btn ${task === item.id ? "active" : ""}`}
                >
                  <span>{item.label}</span>
                  <small>{item.description}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="neo-block">
            <p className="neo-label">Connection</p>
            <div className="neo-kv">
              <span>Mode</span>
              <strong>{result.connectionMode}</strong>
            </div>
            <div className="neo-kv">
              <span>Live DataHub</span>
              <strong>
                {result.connectionMode === "live-datahub"
                  ? "Connected"
                  : "Sample mode"}
              </strong>
            </div>
            <div className="neo-kv">
              <span>Current task</span>
              <strong>{selectedTask?.label || "Discover trusted data"}</strong>
            </div>
            <p className="neo-help">
              GraphQL is used here for read/search flows. For bulk metadata
              writes and high-throughput ingestion, use DataHub Python/Java
              SDKs.
            </p>
          </div>

          <div className="neo-block">
            <p className="neo-label">RAG index</p>
            <div className="neo-kv">
              <span>Status</span>
              <strong>{ragStatus.ready ? "Ready" : "Not built"}</strong>
            </div>
            <div className="neo-kv">
              <span>Chunks</span>
              <strong>{ragStatus.chunkCount}</strong>
            </div>
            <div className="neo-kv">
              <span>Built at</span>
              <strong>{ragStatus.builtAt || "—"}</strong>
            </div>
            <div className="neo-header-actions" style={{ marginTop: 10 }}>
              <button
                className="neo-secondary"
                onClick={() => void refreshRagStatus()}
                disabled={ragLoading || loading}
              >
                Refresh
              </button>
              <button
                className="neo-primary"
                onClick={() => void buildRagIndex()}
                disabled={ragLoading || loading}
              >
                {ragLoading ? "Building…" : "Train chunks"}
              </button>
            </div>
            <p className="neo-help">
              &quot;Train chunks&quot; builds a local retrieval index from docs
              and datasets so answers are grounded in your project corpus.
            </p>
          </div>

          <div className="neo-block">
            <p className="neo-label">Quick prompts</p>
            <div className="neo-chip-wrap">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  className="neo-chip"
                  onClick={() => applyPrompt(prompt)}
                  disabled={loading}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </aside>

        <section className="neo-chat">
          <div className="neo-tab-body-agent">
            <header className="neo-chat-header">
              <div>
                <h1>New Conversation</h1>
                <p>
                  Ask a data question and the agent returns grounded context.
                </p>
              </div>
              <div className="neo-header-actions">
                <button
                  className="neo-secondary"
                  onClick={applySample}
                  disabled={loading}
                >
                  Load sample
                </button>
                <button
                  className="neo-secondary"
                  onClick={resetWorkspace}
                  disabled={loading}
                >
                  Reset all
                </button>
              </div>
            </header>

            {actionNote ? (
              <div className="neo-action-note">{actionNote}</div>
            ) : null}

            <div className="neo-messages" ref={messagesRef}>
              <div className="neo-message user">
                <div className="neo-message-title">You</div>
                <div className="neo-message-body">
                  {question || "Type your message…"}
                </div>
              </div>

              <div className="neo-message ai">
                <div className="neo-message-title">Agent summary</div>
                <div className="neo-message-body">{result.summary}</div>
              </div>

              <div className="neo-message ai">
                <div className="neo-message-title">Recommendation</div>
                <div className="neo-message-body pre">
                  {result.recommendation}
                </div>
              </div>

              <div className="neo-message ai">
                <div className="neo-message-title">Insights</div>
                <p className="neo-chart-note">
                  Plotting is muted in this build. Review matched assets and
                  generated artifacts only.
                </p>
              </div>

              <div className="neo-message ai">
                <div className="neo-message-title">Generated artifact</div>
                <pre className="neo-code">{result.generatedArtifact}</pre>
                <div className="neo-copy-wrap">
                  <button
                    className="neo-secondary"
                    onClick={() => void copyArtifact()}
                    disabled={!result.generatedArtifact}
                  >
                    {copyLabel}
                  </button>
                </div>
              </div>

              <div className="neo-assets">
                <div className="neo-section-title">Matched assets</div>
                {result.assets.length === 0 ? (
                  <div className="neo-empty">
                    No assets yet. Run the agent to load DataHub context.
                  </div>
                ) : (
                  result.assets.map((asset) => (
                    <div key={asset.urn} className="neo-asset-card">
                      <div className="neo-asset-head">
                        <strong>{asset.name}</strong>
                        <span>{asset.score ?? 0}</span>
                      </div>
                      <p className="neo-urn">{asset.urn}</p>
                      {asset.description ? <p>{asset.description}</p> : null}
                    </div>
                  ))
                )}
              </div>
            </div>

            <footer className="neo-input-area">
              <textarea
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    (event.metaKey || event.ctrlKey) &&
                    event.key === "Enter"
                  ) {
                    event.preventDefault();
                    void runAnalysis();
                  }
                }}
                rows={3}
                placeholder="Type your message here..."
                aria-label="Question input"
              />
              <div className="neo-input-actions">
                <button
                  className="neo-secondary"
                  onClick={() => {
                    setQuestion("");
                    setActionNote("Input cleared.");
                  }}
                  disabled={loading}
                >
                  Clear input
                </button>
                <button
                  className="neo-primary"
                  onClick={() => runAnalysis()}
                  disabled={loading || !question.trim()}
                >
                  {loading ? "Running…" : "Run agent"}
                </button>
              </div>
              {loading ? <p className="neo-status">Working on it…</p> : null}
              {error ? <p className="neo-error">{error}</p> : null}
              <p className="neo-footnote">
                Shortcut: <code>⌘/Ctrl + Enter</code> to run instantly.
              </p>
              <p className="neo-footnote">
                Tip: set <code>DATAHUB_MODE=live</code>,{" "}
                <code>DATAHUB_GRAPHQL_URL</code>, and a token to query your real
                catalog.
              </p>
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}
