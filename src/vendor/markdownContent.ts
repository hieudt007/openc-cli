/**
 * VENDORED from web-base `src/services/themes/renderer/markdownContent.ts`
 * (hieudt007/web-base, master 09232c20). Copied verbatim except this header.
 * It imports only `marked` + `sanitize-html`. See src/vendor/README.md.
 */
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

/**
 * Regex detecting HTML block-level structure that indicates content is already
 * serialized as HTML (e.g. legacy RTE, WordPress import, BlockNote HTML)
 * rather than Markdown / plain text.
 */
const HTML_BLOCK_TAG_REGEX =
  /<\s*(?:p|div|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|th|td|blockquote|pre|section|article|aside|header|footer|main|nav|figure|figcaption|dl|dt|dd|details|summary)\b[^>]*>/i;

const MARKDOWN_ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr",
  "strong", "b", "em", "i", "u", "s", "del", "mark", "sub", "sup",
  "blockquote", "pre", "code",
  "ul", "ol", "li",
  "a", "img", "figure", "figcaption",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td",
  "span", "div", "input", "details", "summary",
];

const MARKDOWN_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: MARKDOWN_ALLOWED_TAGS,
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading"],
    input: ["type", "checked", "disabled"],
    th: ["align", "colspan", "rowspan"],
    td: ["align", "colspan", "rowspan"],
    "*": ["class", "id"],
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => {
      if (attribs.target === "_blank") {
        const relTokens = new Set((attribs.rel || "").split(/\s+/).filter(Boolean));
        relTokens.add("noopener");
        relTokens.add("noreferrer");
        return { tagName, attribs: { ...attribs, rel: [...relTokens].join(" ") } };
      }
      return { tagName, attribs };
    },
  },
};

/**
 * Returns true if the string already contains block-level HTML tags.
 */
export function looksLikeHtmlContent(value: string): boolean {
  return HTML_BLOCK_TAG_REGEX.test(value);
}

/**
 * Parses GFM Markdown into sanitized HTML suitable for storefront rendering.
 */
export function parseMarkdownToSafeHtml(markdown: string): string {
  try {
    const parsed = marked.parse(markdown, { gfm: true, breaks: true }) as string;
    return sanitizeHtml(parsed, MARKDOWN_SANITIZE_OPTIONS);
  } catch {
    return markdown;
  }
}

/**
 * Ensures rich-text storefront strings stored as Markdown (e.g. BlockNote lossy Markdown)
 * are converted to HTML, while leaving pre-rendered HTML strings untouched.
 */
export function ensureRichContentHtml(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  const text = typeof raw === "string" ? raw : String(raw);
  if (!text.trim()) return text;
  if (looksLikeHtmlContent(text)) return text;
  return parseMarkdownToSafeHtml(text);
}

/**
 * Converts Markdown content to sanitized HTML while preserving any embedded
 * theme section shortcodes (`<!-- section:... -->`, `<div data-theme-section="...">`, `[section id="..."]`)
 * so `renderContentBodyAndBlocks` can hydrate them afterward.
 */
export function renderMarkdownPreservingShortcodes(raw: string, shortcodeRegex: RegExp): string {
  if (!raw || !raw.trim()) return raw;

  const re = new RegExp(
    shortcodeRegex.source,
    shortcodeRegex.flags.includes("g") ? shortcodeRegex.flags : shortcodeRegex.flags + "g",
  );
  const shortcodes: string[] = [];
  const withoutShortcodes = raw.replace(re, (match) => {
    shortcodes.push(match);
    return "";
  });

  if (looksLikeHtmlContent(withoutShortcodes)) {
    return raw;
  }

  if (shortcodes.length === 0) {
    return parseMarkdownToSafeHtml(raw);
  }

  let index = 0;
  const masked = raw.replace(re, () => `\n\nOSSECTIONPLACEHOLDER${index++}END\n\n`);
  let html = parseMarkdownToSafeHtml(masked);

  for (let i = 0; i < shortcodes.length; i++) {
    const token = `OSSECTIONPLACEHOLDER${i}END`;
    const wrappedPattern = new RegExp(`<p>\\s*${token}\\s*</p>|${token}`, "g");
    html = html.replace(wrappedPattern, () => shortcodes[i]);
  }

  return html;
}
