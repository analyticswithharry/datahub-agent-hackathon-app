import fs from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

import type { ContextAsset } from "@/lib/types";

const DATASETS_DIR = path.join(process.cwd(), "datasets");
const REFRESH_MS = 5 * 60 * 1000;

type CachedCatalog = {
  loadedAt: number;
  assets: ContextAsset[];
};

type DatasetSchema = {
  datasetName: string;
  sourceDb: string;
  objectType: "table" | "view";
  columns: Array<{ name: string; type: string }>;
};

export type ChartPlan = {
  chartType:
    | "line"
    | "area"
    | "bar"
    | "stacked-bar"
    | "pie"
    | "scatter"
    | "histogram"
    | "box-plot"
    | "heatmap";
  title: string;
  dataset: string;
  x?: string;
  y?: string;
  groupBy?: string;
  sql: string;
  rationale: string;
};

export type ChartCapability = {
  name: string;
  category: string;
  possible: boolean;
  reason: string;
};

export type DatabaseOverview = {
  database: string;
  totalObjects: number;
  totalColumns: number;
  objects: Array<{
    name: string;
    type: "table" | "view";
    columns: Array<{ name: string; type: string }>;
  }>;
  chartCapabilities: ChartCapability[];
};

export type ChartPreview = {
  database: string;
  requestedChart: string;
  selectedPlan: ChartPlan;
  points: Array<{ x: string | number; y: number; group?: string }>;
  rowCount: number;
};

let catalogCache: CachedCatalog | null = null;
let schemaCache: { loadedAt: number; schemas: DatasetSchema[] } | null = null;

function sanitizeIdentifier(value: string): string {
  return value.replace(/[^a-zA-Z0-9_]/g, "_");
}

function toTitle(name: string): string {
  return name.replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
}

function inferDomain(folderName: string): string {
  const key = folderName.toLowerCase();
  if (key.includes("health")) return "healthcare";
  if (key.includes("retail")) return "commerce";
  if (key.includes("taxi")) return "mobility";
  return "analytics";
}

function getDbFilesRecursively(rootDir: string): string[] {
  if (!fs.existsSync(rootDir)) return [];

  const out: string[] = [];
  const stack: string[] = [rootDir];

  while (stack.length > 0) {
    const current = stack.pop() as string;
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
        continue;
      }
      if (entry.isFile() && entry.name.toLowerCase().endsWith(".db")) {
        out.push(fullPath);
      }
    }
  }

  return out.sort((a, b) => a.localeCompare(b));
}

function mapDbFileToAssets(dbFile: string): ContextAsset[] {
  const dbBase = path.basename(dbFile, ".db");
  const dbInstance = sanitizeIdentifier(dbBase);
  const folderName = path.basename(path.dirname(dbFile));
  const domain = inferDomain(folderName);
  const assets: ContextAsset[] = [];

  const db = new Database(dbFile, {
    readonly: true,
    fileMustExist: true,
  });

  try {
    const objects = db
      .prepare(
        `
          SELECT name, type
          FROM sqlite_master
          WHERE type IN ('table', 'view')
            AND name NOT LIKE 'sqlite_%'
          ORDER BY name
        `,
      )
      .all() as Array<{ name: string; type: "table" | "view" }>;

    for (const obj of objects) {
      const safeName = obj.name.replace(/'/g, "''");
      const columns = db
        .prepare(`PRAGMA table_info('${safeName}')`)
        .all() as Array<{ name: string }>;

      const topCols = columns
        .map((col) => col.name)
        .filter(Boolean)
        .slice(0, 6);

      const fullName = `${dbInstance}.${obj.name}`;
      const urn = `urn:li:dataset:(urn:li:dataPlatform:sqlite,${fullName},PROD)`;

      assets.push({
        urn,
        name: fullName,
        type: obj.type,
        domain,
        score: obj.type === "table" ? 90 : 78,
        tags: [
          folderName,
          dbInstance,
          obj.type,
          ...topCols.slice(0, 3).map((col) => `col:${col}`),
        ],
        description:
          `${toTitle(folderName)} ${obj.type} from ${dbBase}.db` +
          (topCols.length > 0 ? ` | columns: ${topCols.join(", ")}` : ""),
      });
    }
  } finally {
    db.close();
  }

  return assets;
}

function loadCatalog(): ContextAsset[] {
  const dbFiles = getDbFilesRecursively(DATASETS_DIR);
  const assets = dbFiles.flatMap((dbFile) => {
    try {
      return mapDbFileToAssets(dbFile);
    } catch (error) {
      console.warn(`Failed reading dataset DB ${dbFile}:`, error);
      return [];
    }
  });

  const dedup = new Map<string, ContextAsset>();
  for (const asset of assets) {
    if (!dedup.has(asset.urn)) {
      dedup.set(asset.urn, asset);
    }
  }
  return [...dedup.values()];
}

function scoreMatch(query: string, asset: ContextAsset): number {
  if (query === "*" || query.trim() === "") return 1;

  const text = [
    asset.name,
    asset.description,
    asset.domain,
    ...(asset.tags || []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  let score = 0;
  for (const term of terms) {
    if (text.includes(term)) score += 3;
    if (asset.name.toLowerCase().includes(term)) score += 5;
    if (asset.domain?.toLowerCase().includes(term)) score += 2;
  }
  return score;
}

export function getLocalDatasetCatalog(forceRefresh = false): ContextAsset[] {
  const now = Date.now();
  const fresh =
    !forceRefresh &&
    catalogCache &&
    now - catalogCache.loadedAt < REFRESH_MS &&
    catalogCache.assets.length > 0;

  if (fresh && catalogCache) {
    return catalogCache.assets;
  }

  const assets = loadCatalog();
  catalogCache = { loadedAt: now, assets };
  return assets;
}

export function searchLocalDatasets(query: string): ContextAsset[] {
  const catalog = getLocalDatasetCatalog();
  if (catalog.length === 0) return [];

  const ranked = catalog
    .map((asset) => ({
      asset,
      matchScore: scoreMatch(query, asset),
    }))
    .filter((item) => item.matchScore > 0)
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 30)
    .map((item, idx) => ({
      ...item.asset,
      score: Math.max(1, 100 - idx * 3),
    }));

  return ranked.length > 0 ? ranked : catalog.slice(0, 30);
}

export function getLocalDatasetByUrn(urn: string): ContextAsset | null {
  const catalog = getLocalDatasetCatalog();
  return catalog.find((asset) => asset.urn === urn) || null;
}

function inferDateColumn(col: { name: string; type: string }): boolean {
  const name = col.name.toLowerCase();
  const type = col.type.toLowerCase();
  return (
    /date|time|timestamp|_at$|_dt$|day|month|year/.test(name) ||
    /date|time/.test(type)
  );
}

function inferNumericColumn(col: { name: string; type: string }): boolean {
  const name = col.name.toLowerCase();
  const type = col.type.toLowerCase();
  return (
    /int|real|numeric|decimal|double|float/.test(type) ||
    /amount|count|total|price|qty|quantity|score|distance|duration|fare|tip|refund|age|weight|capacity/.test(
      name,
    )
  );
}

function inferCategoricalColumn(col: { name: string; type: string }): boolean {
  return !inferNumericColumn(col) && !inferDateColumn(col);
}

function quoteIdent(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function loadSchemas(): DatasetSchema[] {
  const dbFiles = getDbFilesRecursively(DATASETS_DIR);
  const out: DatasetSchema[] = [];

  for (const dbFile of dbFiles) {
    const dbBase = path.basename(dbFile, ".db");
    const dbInstance = sanitizeIdentifier(dbBase);

    const db = new Database(dbFile, {
      readonly: true,
      fileMustExist: true,
    });

    try {
      const objects = db
        .prepare(
          `
            SELECT name, type
            FROM sqlite_master
            WHERE type IN ('table', 'view')
              AND name NOT LIKE 'sqlite_%'
            ORDER BY name
          `,
        )
        .all() as Array<{ name: string; type: "table" | "view" }>;

      for (const obj of objects) {
        const safeName = obj.name.replace(/'/g, "''");
        const columns = db
          .prepare(`PRAGMA table_info('${safeName}')`)
          .all() as Array<{ name: string; type: string }>;

        out.push({
          datasetName: `${dbInstance}.${obj.name}`,
          sourceDb: dbBase,
          objectType: obj.type,
          columns: columns.map((c) => ({ name: c.name, type: c.type || "" })),
        });
      }
    } finally {
      db.close();
    }
  }

  return out;
}

function getSchemaCatalog(forceRefresh = false): DatasetSchema[] {
  const now = Date.now();
  const fresh =
    !forceRefresh &&
    schemaCache &&
    now - schemaCache.loadedAt < REFRESH_MS &&
    schemaCache.schemas.length > 0;

  if (fresh && schemaCache) {
    return schemaCache.schemas;
  }

  const schemas = loadSchemas();
  schemaCache = { loadedAt: now, schemas };
  return schemas;
}

function makeChartPlansForSchema(schema: DatasetSchema): ChartPlan[] {
  const numericCols = schema.columns
    .filter(inferNumericColumn)
    .map((c) => c.name);
  const dateCols = schema.columns.filter(inferDateColumn).map((c) => c.name);
  const catCols = schema.columns
    .filter(inferCategoricalColumn)
    .map((c) => c.name)
    .filter((name) => !/^id$/i.test(name));

  if (
    numericCols.length === 0 &&
    dateCols.length === 0 &&
    catCols.length === 0
  ) {
    return [];
  }

  const tableSql = schema.datasetName.includes(".")
    ? schema.datasetName.split(".")[1]
    : schema.datasetName;
  const tableIdent = quoteIdent(tableSql);

  const plans: ChartPlan[] = [];
  const n1 = numericCols[0];
  const n2 = numericCols[1];
  const d1 = dateCols[0];
  const c1 = catCols[0];

  if (d1 && n1) {
    plans.push({
      chartType: "line",
      title: `${schema.datasetName} trend over time`,
      dataset: schema.datasetName,
      x: d1,
      y: `sum(${n1})`,
      sql: `SELECT ${quoteIdent(d1)} AS x, SUM(${quoteIdent(n1)}) AS y\nFROM ${tableIdent}\nWHERE ${quoteIdent(d1)} IS NOT NULL\nGROUP BY 1\nORDER BY 1;`,
      rationale: "Best for time trends and anomalies.",
    });

    plans.push({
      chartType: "area",
      title: `${schema.datasetName} cumulative area`,
      dataset: schema.datasetName,
      x: d1,
      y: `sum(${n1})`,
      sql: `SELECT ${quoteIdent(d1)} AS x, SUM(${quoteIdent(n1)}) AS y\nFROM ${tableIdent}\nWHERE ${quoteIdent(d1)} IS NOT NULL\nGROUP BY 1\nORDER BY 1;`,
      rationale: "Good for magnitude over time.",
    });
  }

  if (c1 && n1) {
    plans.push({
      chartType: "bar",
      title: `${schema.datasetName} by ${c1}`,
      dataset: schema.datasetName,
      x: c1,
      y: `sum(${n1})`,
      sql: `SELECT ${quoteIdent(c1)} AS category, SUM(${quoteIdent(n1)}) AS value\nFROM ${tableIdent}\nWHERE ${quoteIdent(c1)} IS NOT NULL\nGROUP BY 1\nORDER BY 2 DESC\nLIMIT 20;`,
      rationale: "Compare categories quickly.",
    });

    plans.push({
      chartType: "pie",
      title: `${schema.datasetName} share by ${c1}`,
      dataset: schema.datasetName,
      groupBy: c1,
      y: `sum(${n1})`,
      sql: `SELECT ${quoteIdent(c1)} AS category, SUM(${quoteIdent(n1)}) AS value\nFROM ${tableIdent}\nWHERE ${quoteIdent(c1)} IS NOT NULL\nGROUP BY 1\nORDER BY 2 DESC\nLIMIT 10;`,
      rationale: "Composition / contribution analysis.",
    });

    plans.push({
      chartType: "box-plot",
      title: `${schema.datasetName} distribution by ${c1}`,
      dataset: schema.datasetName,
      x: c1,
      y: n1,
      sql: `SELECT ${quoteIdent(c1)} AS category, ${quoteIdent(n1)} AS value\nFROM ${tableIdent}\nWHERE ${quoteIdent(c1)} IS NOT NULL AND ${quoteIdent(n1)} IS NOT NULL\nLIMIT 5000;`,
      rationale: "Spread and outlier detection by category.",
    });
  }

  if (n1) {
    plans.push({
      chartType: "histogram",
      title: `${schema.datasetName} histogram of ${n1}`,
      dataset: schema.datasetName,
      x: `${n1}_bucket`,
      y: "count(*)",
      sql: `SELECT CAST(${quoteIdent(n1)} AS INT) AS bucket, COUNT(*) AS count\nFROM ${tableIdent}\nWHERE ${quoteIdent(n1)} IS NOT NULL\nGROUP BY 1\nORDER BY 1;`,
      rationale: "Distribution shape and skew.",
    });
  }

  if (n1 && n2) {
    plans.push({
      chartType: "scatter",
      title: `${schema.datasetName} ${n1} vs ${n2}`,
      dataset: schema.datasetName,
      x: n1,
      y: n2,
      sql: `SELECT ${quoteIdent(n1)} AS x, ${quoteIdent(n2)} AS y\nFROM ${tableIdent}\nWHERE ${quoteIdent(n1)} IS NOT NULL AND ${quoteIdent(n2)} IS NOT NULL\nLIMIT 3000;`,
      rationale: "Correlation and cluster spotting.",
    });
  }

  if (d1 && c1 && n1) {
    plans.push({
      chartType: "stacked-bar",
      title: `${schema.datasetName} stacked by ${c1} over ${d1}`,
      dataset: schema.datasetName,
      x: d1,
      y: `sum(${n1})`,
      groupBy: c1,
      sql: `SELECT ${quoteIdent(d1)} AS x, ${quoteIdent(c1)} AS series, SUM(${quoteIdent(n1)}) AS y\nFROM ${tableIdent}\nWHERE ${quoteIdent(d1)} IS NOT NULL AND ${quoteIdent(c1)} IS NOT NULL\nGROUP BY 1,2\nORDER BY 1;`,
      rationale: "Trend + composition in one chart.",
    });
  }

  if (d1 && n1) {
    plans.push({
      chartType: "heatmap",
      title: `${schema.datasetName} weekday heatmap`,
      dataset: schema.datasetName,
      x: "weekday",
      y: "hour_or_bucket",
      sql: `SELECT strftime('%w', ${quoteIdent(d1)}) AS weekday, COUNT(*) AS value\nFROM ${tableIdent}\nWHERE ${quoteIdent(d1)} IS NOT NULL\nGROUP BY 1\nORDER BY 1;`,
      rationale: "Detect cyclical activity patterns.",
    });
  }

  return plans;
}

export function buildChartPlans(params?: {
  datasetNames?: string[];
  sourceDbs?: string[];
  query?: string;
  limit?: number;
}): ChartPlan[] {
  const limit = params?.limit ?? 40;
  const requested = new Set(
    (params?.datasetNames || []).map((n) => n.toLowerCase()),
  );
  const requestedDbs = new Set(
    (params?.sourceDbs || []).map((n) => n.toLowerCase()),
  );
  const queryTerms = (params?.query || "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const schemas = getSchemaCatalog();

  const filtered = schemas.filter((schema) => {
    if (requestedDbs.size > 0) {
      return requestedDbs.has(schema.sourceDb.toLowerCase());
    }
    if (requested.size > 0) {
      return requested.has(schema.datasetName.toLowerCase());
    }
    if (queryTerms.length === 0) return true;

    const haystack = [
      schema.datasetName,
      schema.sourceDb,
      ...schema.columns.map((c) => c.name),
    ]
      .join(" ")
      .toLowerCase();

    return queryTerms.some((t) => haystack.includes(t));
  });

  const allPlans = filtered.flatMap((schema) =>
    makeChartPlansForSchema(schema),
  );

  const dedup = new Map<string, ChartPlan>();
  for (const p of allPlans) {
    const key = `${p.chartType}|${p.dataset}|${p.title}`;
    if (!dedup.has(key)) dedup.set(key, p);
  }

  return [...dedup.values()].slice(0, limit);
}

type FeatureFlags = {
  hasNumeric: boolean;
  hasDate: boolean;
  hasCategorical: boolean;
  hasGeo: boolean;
  hasText: boolean;
  hasPrediction: boolean;
  hasOpenHighLowClose: boolean;
  hasVolume: boolean;
  hasSourceTarget: boolean;
  hasHierarchy: boolean;
  hasClusterLabel: boolean;
  hasEmbeddingLike: boolean;
};

const CHART_DEFINITIONS: Array<{
  name: string;
  category: string;
  needs: Array<keyof FeatureFlags>;
}> = [
  // Comparison
  {
    name: "Bar Plot",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Horizontal Bar Plot",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Grouped Bar Plot",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Stacked Bar Plot",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "100% Stacked Bar Plot",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Lollipop Chart",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Dot Plot",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Dumbbell Plot",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },
  { name: "Bullet Chart", category: "Comparison", needs: ["hasNumeric"] },
  {
    name: "Pareto Chart",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },
  { name: "Waterfall Chart", category: "Comparison", needs: ["hasNumeric"] },
  {
    name: "Funnel Chart",
    category: "Comparison",
    needs: ["hasCategorical", "hasNumeric"],
  },

  // Distribution
  { name: "Histogram", category: "Distribution", needs: ["hasNumeric"] },
  {
    name: "KDE (Kernel Density Estimate)",
    category: "Distribution",
    needs: ["hasNumeric"],
  },
  { name: "Density Plot", category: "Distribution", needs: ["hasNumeric"] },
  { name: "Box Plot", category: "Distribution", needs: ["hasNumeric"] },
  { name: "Violin Plot", category: "Distribution", needs: ["hasNumeric"] },
  { name: "Boxen Plot", category: "Distribution", needs: ["hasNumeric"] },
  { name: "ECDF Plot", category: "Distribution", needs: ["hasNumeric"] },
  { name: "Rug Plot", category: "Distribution", needs: ["hasNumeric"] },
  {
    name: "Strip Plot",
    category: "Distribution",
    needs: ["hasNumeric", "hasCategorical"],
  },
  {
    name: "Swarm Plot",
    category: "Distribution",
    needs: ["hasNumeric", "hasCategorical"],
  },
  { name: "QQ Plot", category: "Distribution", needs: ["hasNumeric"] },
  { name: "PP Plot", category: "Distribution", needs: ["hasNumeric"] },
  {
    name: "Frequency Polygon",
    category: "Distribution",
    needs: ["hasNumeric"],
  },

  // Relationship / Correlation
  {
    name: "Scatter Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Bubble Chart",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Hexbin Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Joint Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Pair Plot (Scatter Matrix)",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Regression Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Residual Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Correlation Heatmap",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Covariance Heatmap",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Contour Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "2D Density Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "3D Scatter Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Surface Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },
  {
    name: "Wireframe Plot",
    category: "Relationship / Correlation",
    needs: ["hasNumeric"],
  },

  // Time Series
  {
    name: "Line Plot",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Multiple Line Plot",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric", "hasCategorical"],
  },
  {
    name: "Area Plot",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Stacked Area Plot",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric", "hasCategorical"],
  },
  {
    name: "Streamgraph",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric", "hasCategorical"],
  },
  {
    name: "Step Plot",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Time Series Plot",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Rolling Mean Plot",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Rolling Standard Deviation Plot",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Candlestick Chart",
    category: "Time Series",
    needs: ["hasDate", "hasOpenHighLowClose"],
  },
  {
    name: "OHLC Chart",
    category: "Time Series",
    needs: ["hasDate", "hasOpenHighLowClose"],
  },
  {
    name: "Seasonal Plot",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric"],
  },
  { name: "Lag Plot", category: "Time Series", needs: ["hasNumeric"] },
  {
    name: "Autocorrelation Plot (ACF)",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Partial Autocorrelation Plot (PACF)",
    category: "Time Series",
    needs: ["hasDate", "hasNumeric"],
  },

  // Composition
  {
    name: "Pie Chart",
    category: "Composition",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Donut Chart",
    category: "Composition",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Treemap",
    category: "Composition",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Sunburst Chart",
    category: "Composition",
    needs: ["hasHierarchy", "hasNumeric"],
  },
  {
    name: "Waffle Chart",
    category: "Composition",
    needs: ["hasCategorical", "hasNumeric"],
  },
  { name: "Mosaic Plot", category: "Composition", needs: ["hasCategorical"] },
  {
    name: "Icicle Plot",
    category: "Composition",
    needs: ["hasHierarchy", "hasNumeric"],
  },

  // Categorical
  { name: "Count Plot", category: "Categorical", needs: ["hasCategorical"] },
  {
    name: "Box Plot by Category",
    category: "Categorical",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Violin Plot by Category",
    category: "Categorical",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Point Plot",
    category: "Categorical",
    needs: ["hasCategorical", "hasNumeric"],
  },

  // Statistical
  {
    name: "Error Bar Plot",
    category: "Statistical",
    needs: ["hasCategorical", "hasNumeric"],
  },
  {
    name: "Confidence Interval Plot",
    category: "Statistical",
    needs: ["hasCategorical", "hasNumeric"],
  },
  { name: "Forest Plot", category: "Statistical", needs: ["hasNumeric"] },
  {
    name: "Calibration Plot",
    category: "Statistical",
    needs: ["hasPrediction"],
  },
  { name: "Bland-Altman Plot", category: "Statistical", needs: ["hasNumeric"] },
  { name: "ROC Curve", category: "Statistical", needs: ["hasPrediction"] },
  {
    name: "Precision-Recall Curve",
    category: "Statistical",
    needs: ["hasPrediction"],
  },
  { name: "Lift Curve", category: "Statistical", needs: ["hasPrediction"] },
  { name: "Gain Curve", category: "Statistical", needs: ["hasPrediction"] },
  { name: "Lorenz Curve", category: "Statistical", needs: ["hasNumeric"] },

  // ML evaluation
  {
    name: "Confusion Matrix",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "Learning Curve",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "Validation Curve",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "Feature Importance Plot",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "SHAP Summary Plot",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "SHAP Dependence Plot",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "SHAP Force Plot",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "SHAP Waterfall Plot",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "PDP (Partial Dependence Plot)",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "ICE Plot",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "Decision Boundary Plot",
    category: "Machine Learning Evaluation",
    needs: ["hasPrediction"],
  },
  {
    name: "Elbow Plot",
    category: "Machine Learning Evaluation",
    needs: ["hasClusterLabel", "hasNumeric"],
  },
  {
    name: "Silhouette Plot",
    category: "Machine Learning Evaluation",
    needs: ["hasClusterLabel", "hasNumeric"],
  },
  {
    name: "Dendrogram",
    category: "Machine Learning Evaluation",
    needs: ["hasHierarchy", "hasNumeric"],
  },

  // Dimensionality reduction
  {
    name: "PCA Scatter Plot",
    category: "Dimensionality Reduction",
    needs: ["hasEmbeddingLike", "hasNumeric"],
  },
  {
    name: "PCA Biplot",
    category: "Dimensionality Reduction",
    needs: ["hasEmbeddingLike", "hasNumeric"],
  },
  {
    name: "t-SNE Plot",
    category: "Dimensionality Reduction",
    needs: ["hasEmbeddingLike", "hasNumeric"],
  },
  {
    name: "UMAP Plot",
    category: "Dimensionality Reduction",
    needs: ["hasEmbeddingLike", "hasNumeric"],
  },
  {
    name: "MDS Plot",
    category: "Dimensionality Reduction",
    needs: ["hasEmbeddingLike", "hasNumeric"],
  },

  // Network/flow
  {
    name: "Network Graph",
    category: "Network & Graph",
    needs: ["hasSourceTarget"],
  },
  {
    name: "Node-Link Diagram",
    category: "Network & Graph",
    needs: ["hasSourceTarget"],
  },
  {
    name: "Force Directed Graph",
    category: "Network & Graph",
    needs: ["hasSourceTarget"],
  },
  {
    name: "Sankey Diagram",
    category: "Flow & Process",
    needs: ["hasSourceTarget", "hasNumeric"],
  },
  {
    name: "Chord Diagram",
    category: "Flow & Process",
    needs: ["hasSourceTarget"],
  },
  { name: "Tree Diagram", category: "Hierarchical", needs: ["hasHierarchy"] },
  { name: "Radial Tree", category: "Hierarchical", needs: ["hasHierarchy"] },
  { name: "Mind Map", category: "Network & Graph", needs: ["hasHierarchy"] },

  // Text
  { name: "Word Cloud", category: "Text Visualization", needs: ["hasText"] },
  {
    name: "Word Frequency Plot",
    category: "Text Visualization",
    needs: ["hasText"],
  },
  { name: "N-gram Plot", category: "Text Visualization", needs: ["hasText"] },
  {
    name: "Topic Visualization",
    category: "Text Visualization",
    needs: ["hasText"],
  },
  { name: "TF-IDF Plot", category: "Text Visualization", needs: ["hasText"] },

  // Financial
  {
    name: "Volume Plot",
    category: "Financial",
    needs: ["hasDate", "hasVolume"],
  },
  {
    name: "Bollinger Bands",
    category: "Financial",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Moving Average Plot",
    category: "Financial",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "MACD Plot",
    category: "Financial",
    needs: ["hasDate", "hasNumeric"],
  },
  { name: "RSI Plot", category: "Financial", needs: ["hasDate", "hasNumeric"] },

  // Scientific / geo / specialized
  {
    name: "Quiver Plot",
    category: "Scientific / Engineering",
    needs: ["hasNumeric"],
  },
  {
    name: "Vector Field Plot",
    category: "Scientific / Engineering",
    needs: ["hasNumeric"],
  },
  {
    name: "Spectrogram",
    category: "Scientific / Engineering",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Polar Plot",
    category: "Scientific / Engineering",
    needs: ["hasNumeric"],
  },
  { name: "Choropleth Map", category: "Geographic (Map)", needs: ["hasGeo"] },
  {
    name: "Bubble Map",
    category: "Geographic (Map)",
    needs: ["hasGeo", "hasNumeric"],
  },
  { name: "Scatter Map", category: "Geographic (Map)", needs: ["hasGeo"] },
  {
    name: "Density Map",
    category: "Geographic (Map)",
    needs: ["hasGeo", "hasNumeric"],
  },
  { name: "Interactive Map", category: "Geographic (Map)", needs: ["hasGeo"] },
  {
    name: "Radar Chart",
    category: "Specialized",
    needs: ["hasNumeric", "hasCategorical"],
  },
  {
    name: "Parallel Coordinates Plot",
    category: "Specialized",
    needs: ["hasNumeric"],
  },
  {
    name: "Calendar Heatmap",
    category: "Specialized",
    needs: ["hasDate", "hasNumeric"],
  },
  {
    name: "Gantt Chart",
    category: "Specialized",
    needs: ["hasDate", "hasCategorical"],
  },
  { name: "Timeline Chart", category: "Specialized", needs: ["hasDate"] },
];

const PREVIEW_FRIENDLY_CHARTS = new Set<string>([
  // Comparison
  "Bar Plot",
  "Horizontal Bar Plot",
  "Grouped Bar Plot",
  "Stacked Bar Plot",
  "100% Stacked Bar Plot",
  "Waterfall Chart",
  "Funnel Chart",

  // Distribution / Categorical
  "Histogram",
  "Box Plot",
  "Box Plot by Category",
  "Count Plot",
  "Point Plot",

  // Relationship
  "Scatter Plot",
  "Bubble Chart",
  "Correlation Heatmap",

  // Time Series
  "Line Plot",
  "Area Plot",
  "Time Series Plot",

  // Composition
  "Pie Chart",
  "Donut Chart",
  "Treemap",
]);

function inferFeatureFlags(schemas: DatasetSchema[]): FeatureFlags {
  const allColumns = schemas.flatMap((s) =>
    s.columns.map((c) => c.name.toLowerCase()),
  );
  const joined = allColumns.join(" ");

  const hasNumeric = schemas.some((s) => s.columns.some(inferNumericColumn));
  const hasDate = schemas.some((s) => s.columns.some(inferDateColumn));
  const hasCategorical = schemas.some((s) =>
    s.columns.some(inferCategoricalColumn),
  );
  const hasGeo =
    /lat|latitude|lon|longitude|country|state|city|postal|zipcode|region/.test(
      joined,
    );
  const hasText =
    /description|notes|comment|name|reason|medication|condition/.test(joined);
  const hasPrediction =
    /pred|prob|score|label|actual|target|class|outcome/.test(joined);
  const hasOpenHighLowClose = /\bopen\b|\bhigh\b|\blow\b|\bclose\b/.test(
    joined,
  );
  const hasVolume = /volume|qty|quantity|count/.test(joined);
  const hasSourceTarget =
    /source|target|from|to|origin|destination|upstream|downstream/.test(joined);
  const hasHierarchy = /parent|child|level|path|tree|category|segment/.test(
    joined,
  );
  const hasClusterLabel = /cluster|segment|group/.test(joined);
  const hasEmbeddingLike = /pca|tsne|umap|component|embedding|dim/.test(joined);

  return {
    hasNumeric,
    hasDate,
    hasCategorical,
    hasGeo,
    hasText,
    hasPrediction,
    hasOpenHighLowClose,
    hasVolume,
    hasSourceTarget,
    hasHierarchy,
    hasClusterLabel,
    hasEmbeddingLike,
  };
}

function capabilityReason(
  needs: Array<keyof FeatureFlags>,
  flags: FeatureFlags,
): string {
  const missing = needs.filter((n) => !flags[n]);
  if (missing.length === 0)
    return "Required variables are present in this database.";
  return `Missing: ${missing.join(", ")}`;
}

export function getDatabaseOverviews(): DatabaseOverview[] {
  const schemas = getSchemaCatalog();
  const grouped = new Map<string, DatasetSchema[]>();

  for (const schema of schemas) {
    const key = schema.sourceDb;
    const arr = grouped.get(key) || [];
    arr.push(schema);
    grouped.set(key, arr);
  }

  return [...grouped.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([database, dbSchemas]) => {
      const flags = inferFeatureFlags(dbSchemas);
      const filteredDefinitions = CHART_DEFINITIONS.filter((d) =>
        PREVIEW_FRIENDLY_CHARTS.has(d.name),
      );

      const chartCapabilities = filteredDefinitions.map((d) => {
        const possible = d.needs.every((n) => flags[n]);
        return {
          name: d.name,
          category: d.category,
          possible,
          reason: capabilityReason(d.needs, flags),
        };
      });

      return {
        database,
        totalObjects: dbSchemas.length,
        totalColumns: dbSchemas.reduce((acc, s) => acc + s.columns.length, 0),
        objects: dbSchemas.map((s) => ({
          name: s.datasetName,
          type: s.objectType,
          columns: s.columns,
        })),
        chartCapabilities,
      };
    });
}

function mapChartNameToPlanType(
  chartName: string,
): ChartPlan["chartType"] | null {
  const name = chartName.toLowerCase();

  if (
    /line|time|rolling|seasonal|lag|autocorrelation|acf|pacf|step|area|streamgraph|moving average|macd|rsi|bollinger|timeline/.test(
      name,
    )
  ) {
    if (/area|streamgraph/.test(name)) return "area";
    return "line";
  }

  if (/pie|donut|treemap|sunburst|waffle|mosaic|icicle/.test(name)) {
    return "pie";
  }

  if (/scatter|bubble|hexbin|joint|pair|regression|residual|3d/.test(name)) {
    return "scatter";
  }

  if (/hist|kde|density|ecdf|qq|pp|frequency polygon/.test(name)) {
    return "histogram";
  }

  if (/box|violin|strip|swarm/.test(name)) {
    return "box-plot";
  }

  if (/heatmap|calendar/.test(name)) {
    return "heatmap";
  }

  if (/stacked/.test(name)) {
    return "stacked-bar";
  }

  if (
    /bar|count|point|pareto|waterfall|funnel|radar|parallel|gantt|network|sankey|chord|tree|mind/.test(
      name,
    )
  ) {
    return "bar";
  }

  return null;
}

function normalizePointValue(value: unknown): string | number {
  if (value == null) return "N/A";
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value * 1000) / 1000;
  }
  return String(value);
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function findDatabaseFile(database: string): string | null {
  const dbFiles = getDbFilesRecursively(DATASETS_DIR);
  const wanted = database.toLowerCase();
  const matched = dbFiles.find(
    (file) => path.basename(file, ".db").toLowerCase() === wanted,
  );
  return matched || null;
}

export function getChartPreviewForDatabase(params: {
  database: string;
  chartName: string;
  maxPoints?: number;
}): ChartPreview {
  const maxPoints = Math.max(20, Math.min(600, params.maxPoints ?? 180));
  const filePath = findDatabaseFile(params.database);

  if (!filePath) {
    throw new Error(`Database file not found for ${params.database}.`);
  }

  const targetType = mapChartNameToPlanType(params.chartName);
  const plans = buildChartPlans({
    sourceDbs: [params.database],
    limit: 200,
  });

  if (plans.length === 0) {
    throw new Error(`No chart plans available for ${params.database}.`);
  }

  const selectedPlan =
    (targetType ? plans.find((p) => p.chartType === targetType) : null) ||
    plans[0];

  const db = new Database(filePath, {
    readonly: true,
    fileMustExist: true,
  });

  try {
    const rows = db.prepare(selectedPlan.sql).all() as Array<
      Record<string, unknown>
    >;

    const points = rows
      .reduce<Array<{ x: string | number; y: number; group?: string }>>(
        (acc, row) => {
          const xRaw =
            row.x ??
            row.category ??
            row.bucket ??
            row.weekday ??
            row.series ??
            Object.values(row)[0];
          const yRaw =
            row.y ??
            row.value ??
            row.count ??
            row.total ??
            Object.values(row)[1];
          const groupRaw = row.group ?? row.series ?? row.category;
          const y = toFiniteNumber(yRaw);

          if (y == null) return acc;

          acc.push({
            x: normalizePointValue(xRaw),
            y,
            group: groupRaw == null ? undefined : String(groupRaw),
          });

          return acc;
        },
        [],
      )
      .slice(0, maxPoints);

    if (points.length === 0) {
      throw new Error(
        `No plottable rows produced for ${params.chartName} on ${params.database}.`,
      );
    }

    return {
      database: params.database,
      requestedChart: params.chartName,
      selectedPlan,
      points,
      rowCount: points.length,
    };
  } finally {
    db.close();
  }
}
