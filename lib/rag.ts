import fs from "node:fs";
import path from "node:path";

type RagChunk = {
  id: string;
  source: string;
  text: string;
  tokenCount: number;
};

type RagIndexFile = {
  builtAt: string;
  roots: string[];
  chunks: RagChunk[];
};

type RankedChunk = RagChunk & { score: number };

const INDEX_DIR = path.join(process.cwd(), ".rag");
const INDEX_PATH = path.join(INDEX_DIR, "index.json");
const MAX_FILE_BYTES = 1_500_000;
const TARGET_CHUNK_WORDS = 220;
const CHUNK_OVERLAP_WORDS = 40;
const MAX_CHUNKS_PER_FILE = 80;

let inMemoryIndex: RagIndexFile | null = null;

const ALLOWED_EXTENSIONS = new Set([
  ".md",
  ".txt",
  ".csv",
  ".json",
  ".yml",
  ".yaml",
]);

function normalizeToken(token: string): string {
  return token
    .toLowerCase()
    .replace(/[^a-z0-9_\-]/g, "")
    .trim();
}

function tokenize(text: string): string[] {
  return text
    .split(/\s+/)
    .map(normalizeToken)
    .filter((t) => t.length > 1);
}

function ensureIndexDirectory() {
  if (!fs.existsSync(INDEX_DIR)) {
    fs.mkdirSync(INDEX_DIR, { recursive: true });
  }
}

function toRelativeSource(absFilePath: string): string {
  const workspaceRoot = path.resolve(process.cwd(), "..");
  const rel = path.relative(workspaceRoot, absFilePath);
  return rel.startsWith("..") ? absFilePath : rel;
}

function getCorpusRoots(): string[] {
  const workspaceRoot = path.resolve(process.cwd(), "..");
  const candidates = [
    path.join(process.cwd(), "docs"),
    path.join(process.cwd(), "datasets"),
    path.join(workspaceRoot, "documentation"),
    path.join(workspaceRoot, "demo", "rag-studio", "docs"),
    path.join(workspaceRoot, "demo", "rag-studio", "README.md"),
  ];

  return candidates.filter((p) => fs.existsSync(p));
}

function walkFiles(entry: string, bucket: string[]) {
  const stat = fs.statSync(entry);
  if (stat.isDirectory()) {
    const children = fs.readdirSync(entry);
    for (const child of children) {
      if (child === "node_modules" || child.startsWith(".")) continue;
      walkFiles(path.join(entry, child), bucket);
    }
    return;
  }

  const ext = path.extname(entry).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) return;
  if (stat.size === 0 || stat.size > MAX_FILE_BYTES) return;
  bucket.push(entry);
}

function chunkWords(words: string[], source: string): RagChunk[] {
  const chunks: RagChunk[] = [];
  let cursor = 0;
  let chunkIdx = 0;

  while (cursor < words.length && chunks.length < MAX_CHUNKS_PER_FILE) {
    const end = Math.min(cursor + TARGET_CHUNK_WORDS, words.length);
    const slice = words.slice(cursor, end);
    const text = slice.join(" ").trim();
    if (text.length > 0) {
      chunks.push({
        id: `${source}#${chunkIdx}`,
        source,
        text,
        tokenCount: slice.length,
      });
      chunkIdx += 1;
    }
    if (end >= words.length) break;
    cursor = Math.max(0, end - CHUNK_OVERLAP_WORDS);
  }

  return chunks;
}

function chunkCsv(text: string, source: string): RagChunk[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const header = lines[0];
  const body = lines.slice(1);
  const windowSize = 80;
  const overlap = 15;
  const chunks: RagChunk[] = [];

  let cursor = 0;
  let idx = 0;
  while (cursor < body.length && chunks.length < MAX_CHUNKS_PER_FILE) {
    const end = Math.min(cursor + windowSize, body.length);
    const batch = body.slice(cursor, end);
    const textBlock = [
      `CSV Source: ${source}`,
      `Header: ${header}`,
      ...batch,
    ].join("\n");

    chunks.push({
      id: `${source}#csv-${idx}`,
      source,
      text: textBlock,
      tokenCount: tokenize(textBlock).length,
    });

    idx += 1;
    if (end >= body.length) break;
    cursor = Math.max(0, end - overlap);
  }

  return chunks;
}

function chunkFile(filePath: string): RagChunk[] {
  const source = toRelativeSource(filePath);
  const raw = fs.readFileSync(filePath, "utf8");
  const ext = path.extname(filePath).toLowerCase();

  if (ext === ".csv") {
    return chunkCsv(raw, source);
  }

  const words = raw.split(/\s+/).filter(Boolean);
  return chunkWords(words, source);
}

function buildDocumentFrequency(chunks: RagChunk[]) {
  const df = new Map<string, number>();
  for (const chunk of chunks) {
    const unique = new Set(tokenize(chunk.text));
    for (const token of unique) {
      df.set(token, (df.get(token) || 0) + 1);
    }
  }
  return df;
}

function bm25Score(
  chunk: RagChunk,
  queryTokens: string[],
  df: Map<string, number>,
  avgDocLen: number,
  totalDocs: number,
): number {
  if (queryTokens.length === 0) return 0;

  const tf = new Map<string, number>();
  for (const token of tokenize(chunk.text)) {
    tf.set(token, (tf.get(token) || 0) + 1);
  }

  const k1 = 1.2;
  const b = 0.75;
  const dl = Math.max(1, chunk.tokenCount);
  let score = 0;

  for (const q of queryTokens) {
    const n = df.get(q) || 0;
    if (n === 0) continue;
    const f = tf.get(q) || 0;
    if (f === 0) continue;

    const idf = Math.log(1 + (totalDocs - n + 0.5) / (n + 0.5));
    const denom = f + k1 * (1 - b + (b * dl) / Math.max(1, avgDocLen));
    score += (idf * f * (k1 + 1)) / denom;
  }

  return score;
}

function loadIndexFromDisk(): RagIndexFile | null {
  if (!fs.existsSync(INDEX_PATH)) return null;
  try {
    const raw = fs.readFileSync(INDEX_PATH, "utf8");
    const parsed = JSON.parse(raw) as RagIndexFile;
    if (!Array.isArray(parsed.chunks)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getRagStatus() {
  const idx = inMemoryIndex || loadIndexFromDisk();
  if (!idx) {
    return {
      ready: false,
      builtAt: null,
      roots: [],
      chunkCount: 0,
    };
  }

  inMemoryIndex = idx;
  return {
    ready: true,
    builtAt: idx.builtAt,
    roots: idx.roots,
    chunkCount: idx.chunks.length,
  };
}

export function buildRagIndex() {
  const roots = getCorpusRoots();
  const files: string[] = [];
  for (const root of roots) {
    walkFiles(root, files);
  }

  const chunks = files.flatMap((f) => {
    try {
      return chunkFile(f);
    } catch {
      return [] as RagChunk[];
    }
  });

  const index: RagIndexFile = {
    builtAt: new Date().toISOString(),
    roots,
    chunks,
  };

  ensureIndexDirectory();
  fs.writeFileSync(INDEX_PATH, JSON.stringify(index, null, 2), "utf8");
  inMemoryIndex = index;

  return {
    builtAt: index.builtAt,
    roots: index.roots,
    filesIndexed: files.length,
    chunkCount: index.chunks.length,
  };
}

function ensureRagIndexLoaded(): RagIndexFile {
  if (inMemoryIndex) return inMemoryIndex;

  const disk = loadIndexFromDisk();
  if (disk) {
    inMemoryIndex = disk;
    return disk;
  }

  buildRagIndex();
  if (!inMemoryIndex) {
    throw new Error("RAG index is unavailable after build.");
  }
  return inMemoryIndex;
}

export function searchRagContext(query: string, topK = 6): RankedChunk[] {
  const index = ensureRagIndexLoaded();
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0 || index.chunks.length === 0) return [];

  const df = buildDocumentFrequency(index.chunks);
  const avgDocLen =
    index.chunks.reduce((sum, c) => sum + c.tokenCount, 0) /
    Math.max(1, index.chunks.length);

  const ranked = index.chunks
    .map((chunk) => ({
      ...chunk,
      score: bm25Score(chunk, queryTokens, df, avgDocLen, index.chunks.length),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return ranked;
}

export function makeRagContextBlock(
  query: string,
  topK = 6,
): {
  contextText: string;
  sources: string[];
} {
  const hits = searchRagContext(query, topK);
  const sources = [...new Set(hits.map((h) => h.source))];
  const contextText = hits
    .map((h, i) => {
      const trimmed = h.text.slice(0, 1300);
      return `Context ${i + 1} [${h.source}]\n${trimmed}`;
    })
    .join("\n\n");

  return { contextText, sources };
}
