import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(MODULE_DIR, "..", "..", "data", "ui");
const QIAOMU_DIR = path.join(DATA_DIR, "qiaomu");
const UIUX_DIR = path.join(DATA_DIR, "uiux");

const K1 = 1.5;
const B = 0.75;

const STOPWORDS = new Set([
  "to", "in", "on", "at", "is", "of", "by", "or", "an", "if", "no", "so",
  "do", "be", "we", "it", "as", "the", "and", "for", "are", "was",
]);

const SYNONYMS: Record<string, string> = {
  "e-commerce": "ecommerce",
  "dark-mode": "dark",
  darkmode: "dark",
  "light-mode": "light",
  lightmode: "light",
  a11y: "accessibility",
  nav: "navigation",
  colour: "color",
  colours: "colors",
};

type CsvRow = Record<string, string>;

interface DomainSpec {
  file: string;
  searchCols: string[];
  outputCols: string[];
}

export const UIUX_DOMAINS: Record<string, DomainSpec> = {
  product: {
    file: "products.csv",
    searchCols: ["Product Type", "Keywords", "Primary Style Recommendation", "Key Considerations"],
    outputCols: ["Product Type", "Keywords", "Primary Style Recommendation", "Secondary Styles", "Landing Page Pattern", "Color Palette Focus"],
  },
  style: {
    file: "styles.csv",
    searchCols: ["Style Category", "Keywords", "Best For", "Type", "AI Prompt Keywords"],
    outputCols: ["Style Category", "Type", "Keywords", "Primary Colors", "Effects & Animation", "Best For", "AI Prompt Keywords", "Design System Variables"],
  },
  color: {
    file: "colors.csv",
    searchCols: ["Product Type", "Notes"],
    outputCols: ["Product Type", "Primary", "Secondary", "Accent", "Background", "Foreground", "Card", "Muted", "Border", "Notes"],
  },
  typography: {
    file: "typography.csv",
    searchCols: ["Font Pairing Name", "Category", "Mood/Style Keywords", "Best For", "Heading Font", "Body Font"],
    outputCols: ["Font Pairing Name", "Category", "Heading Font", "Body Font", "Mood/Style Keywords", "Best For", "Google Fonts URL", "Notes"],
  },
  landing: {
    file: "landing.csv",
    searchCols: ["Pattern Name", "Keywords", "Section Order", "Primary CTA Placement"],
    outputCols: ["Pattern Name", "Keywords", "Section Order", "Primary CTA Placement", "Color Strategy", "Conversion Optimization"],
  },
  motion: {
    file: "motion.csv",
    searchCols: ["Pattern", "Category", "Use Case", "Physics"],
    outputCols: ["Pattern", "Category", "Use Case", "Duration", "Easing", "CSS/JS Implementation"],
  },
  ux: {
    file: "ux-guidelines.csv",
    searchCols: ["Category", "Issue", "Description", "Do", "Don't"],
    outputCols: ["Category", "Issue", "Platform", "Description", "Do", "Don't", "Severity"],
  },
  reasoning: {
    file: "ui-reasoning.csv",
    searchCols: ["UI_Category", "Recommended_Pattern", "Style_Priority", "Key_Effects"],
    outputCols: ["UI_Category", "Recommended_Pattern", "Style_Priority", "Color_Mood", "Typography_Mood", "Key_Effects", "Anti_Patterns"],
  },
};

function tokenize(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .replace(/[^a-z0-9\s/_-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => SYNONYMS[w] ?? w)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
  return normalized;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim().length > 0)) rows.push(row);
  }
  return rows;
}

const csvCache = new Map<string, CsvRow[]>();

function loadCsvDomain(domain: string): CsvRow[] {
  if (csvCache.has(domain)) return csvCache.get(domain)!;
  const spec = UIUX_DOMAINS[domain];
  if (!spec) return [];
  const filePath = path.join(UIUX_DIR, spec.file);
  if (!fs.existsSync(filePath)) return [];
  const matrix = parseCsv(fs.readFileSync(filePath, "utf8"));
  if (matrix.length < 2) return [];
  const headers = matrix[0].map((h) => h.trim());
  const rows: CsvRow[] = matrix.slice(1).map((cols) => {
    const obj: CsvRow = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = (cols[i] ?? "").trim();
    }
    return obj;
  });
  csvCache.set(domain, rows);
  return rows;
}

function searchCsvBm25(domain: string, query: string, limit: number): Array<Record<string, string | number>> {
  const spec = UIUX_DOMAINS[domain];
  const rows = loadCsvDomain(domain);
  const qTokens = tokenize(query);
  if (!spec || rows.length === 0 || qTokens.length === 0) return [];

  const docs = rows.map((r) => {
    const text = spec.searchCols.map((c) => r[c] ?? "").join(" ");
    return tokenize(text);
  });
  const avgdl = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length);
  const df = new Map<string, number>();
  for (const tokens of docs) {
    for (const t of new Set(tokens)) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }

  const scored: Array<{ idx: number; score: number }> = [];
  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i];
    if (doc.length === 0) continue;
    const tf = new Map<string, number>();
    for (const t of doc) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const qt of qTokens) {
      const f = tf.get(qt) ?? 0;
      if (f === 0) continue;
      const n = df.get(qt) ?? 0;
      const idf = Math.log((docs.length - n + 0.5) / (n + 0.5) + 1);
      score += (idf * (f * (K1 + 1))) / (f + K1 * (1 - B + (B * doc.length) / avgdl));
    }
    if (score > 0) scored.push({ idx: i, score: Number(score.toFixed(3)) });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ idx, score }) => {
    const row = rows[idx];
    const picked: Record<string, string | number> = { _score: score };
    for (const col of spec.outputCols) {
      if (row[col]) picked[col] = row[col];
    }
    return picked;
  });
}

interface QiaomuData {
  learnui: { entries?: Array<Record<string, unknown>>; styles?: Array<Record<string, unknown>> };
  catalog: { cats?: Array<{ s: string; n: string; k: string; c: number }>; items?: Record<string, Array<[string, string]>> };
}

let qiaomuCache: QiaomuData | null = null;

export function loadQiaomuData(): QiaomuData {
  if (qiaomuCache) return qiaomuCache;
  const readJson = <T>(file: string, fallback: T): T => {
    const p = path.join(QIAOMU_DIR, file);
    if (!fs.existsSync(p)) return fallback;
    try {
      return JSON.parse(fs.readFileSync(p, "utf8")) as T;
    } catch {
      return fallback;
    }
  };
  qiaomuCache = {
    learnui: readJson("learnui.json", { entries: [], styles: [] }),
    catalog: readJson("catalog.json", { cats: [], items: {} }),
  };
  return qiaomuCache;
}

function scoreFields(item: Record<string, unknown>, fields: string[], qTokens: string[]): number {
  const hay = fields.map((f) => String(item[f] ?? "")).join(" ").toLowerCase();
  let score = 0;
  for (const t of qTokens) {
    if (hay.includes(t)) score += 1;
  }
  return score;
}

export interface UiSearchResult {
  query: string;
  qiaomu: {
    styles: Array<Record<string, unknown>>;
    components: Array<Record<string, unknown>>;
    catalog: Array<{ category: string; kind: string; brand: string; slug: string; previewUrl: string }>;
  };
  uiux: Record<string, Array<Record<string, string | number>>>;
}

export function searchUiLibrary(
  query: string,
  options: { domains?: string[]; limit?: number } = {},
): UiSearchResult {
  const limit = Math.max(1, Math.min(20, options.limit ?? 5));
  const qTokens = tokenize(query);
  const q = loadQiaomuData();

  const styles = (q.learnui.styles ?? [])
    .map((s) => ({ item: s, score: scoreFields(s, ["slug", "name", "tagline", "description", "tokens", "characteristics"], qTokens) }))
    .filter((x) => qTokens.length === 0 || x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => ({
      slug: x.item.slug,
      name: x.item.name,
      tagline: x.item.tagline,
      prompt: x.item.prompt ?? x.item.description,
    }));

  const components = (q.learnui.entries ?? [])
    .map((e) => ({ item: e, score: scoreFields(e, ["slug", "name", "tagline", "description", "category", "keywords"], qTokens) }))
    .filter((x) => qTokens.length === 0 || x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => ({
      slug: x.item.slug,
      name: x.item.name,
      tagline: x.item.tagline,
      description: x.item.description,
    }));

  const catMeta = new Map((q.catalog.cats ?? []).map((c) => [c.s, c]));
  const catalogHits: Array<{ category: string; kind: string; brand: string; slug: string; previewUrl: string; score: number }> = [];
  for (const [catSlug, list] of Object.entries(q.catalog.items ?? {})) {
    const meta = catMeta.get(catSlug);
    const kind = meta?.k === "sections" ? "sections" : "app-pages";
    for (const [brand, itemSlug] of list) {
      const hay = `${catSlug} ${meta?.n ?? ""} ${brand} ${itemSlug}`.toLowerCase();
      let score = 0;
      for (const t of qTokens) {
        if (hay.includes(t)) score += 1;
      }
      if (qTokens.length === 0 || score > 0) {
        const tail = itemSlug.match(/(\d+)$/)?.[1] ?? "101";
        const previewUrl = `https://agent.kombai.com/kombai-inspiration-library/${kind}/${catSlug}/web/${tail}/index.html`;
        catalogHits.push({ category: meta?.n ?? catSlug, kind, brand, slug: itemSlug, previewUrl, score });
      }
    }
  }
  catalogHits.sort((a, b) => b.score - a.score);

  const requestedDomains = (options.domains && options.domains.length > 0)
    ? options.domains.filter((d) => d in UIUX_DOMAINS)
    : ["product", "style", "color", "typography", "landing", "motion"];

  const uiux: Record<string, Array<Record<string, string | number>>> = {};
  for (const domain of requestedDomains) {
    const hits = searchCsvBm25(domain, query, limit);
    if (hits.length > 0) uiux[domain] = hits;
  }

  return {
    query,
    qiaomu: {
      styles,
      components,
      catalog: catalogHits.slice(0, limit).map(({ category, kind, brand, slug, previewUrl }) => ({
        category,
        kind,
        brand,
        slug,
        previewUrl,
      })),
    },
    uiux,
  };
}
