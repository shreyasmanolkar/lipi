import { syntaxTree, syntaxTreeAvailable } from "@codemirror/language";
import type { EditorState, Text } from "@codemirror/state";
import { StateField } from "./cm-state.ts";
import { settingsFromState } from "./editor-settings.ts";
import { scanMarkdownLine, type Block, type LineScan, type Span, type Zone } from "./markdown-scan.ts";
import type { PluginSettings } from "../settings.ts";

// UTF-16 code units. The total text read by one classification is at most 2 KiB.
const SCAN_LIMIT = 1024;

export interface ContextRequest {
  from: number;
  to: number;
  /** Proposed input immediately after the token. Omit for an explicit choice. */
  boundary?: string;
}

export type ContextDecision =
  | { kind: "prose" | "defer-period" }
  | { kind: "protected"; zone: Zone }
  | { kind: "pause"; reason: "uncertain-markdown" };

const uncertain: ContextDecision = { kind: "pause", reason: "uncertain-markdown" };

interface LineStart {
  block?: Block;
  yamlClosedWithDots?: boolean;
}

class BlockCache {
  private document: Text;
  // Entry i is the incoming block for line i + 1.
  private readonly starts: LineStart[] = [{}];
  private last?: { number: number; scan: LineScan; yamlClosedWithDots?: boolean };

  constructor(doc: Text) {
    this.document = doc;
  }

  update(before: Text, after: Text, firstChanged: number): void {
    const keep = this.document === before ? before.lineAt(firstChanged).number : 1;
    this.starts.length = Math.min(this.starts.length, keep);
    if (this.last && this.last.number >= keep) this.last = undefined;
    this.document = after;
  }

  read(doc: Text, number: number) {
    if (this.document !== doc) this.update(this.document, doc, 0);
    if (this.last?.number === number) return this.last;

    let remaining = SCAN_LIMIT;
    for (let n = Math.min(this.starts.length, number); n <= number; n++) {
      const line = doc.line(n);
      const length = line.to - line.from;
      // Count empty lines as work, too.
      const cost = Math.max(1, length);
      if (cost > remaining) return undefined;
      remaining -= cost;
      const start = this.starts[n - 1];
      const scan = scanMarkdownLine(line.text, n, start.block);
      this.starts[n] = scan.next === start.block && !scan.yamlDotsEnd
        ? start
        : { block: scan.next, yamlClosedWithDots: start.yamlClosedWithDots || scan.yamlDotsEnd };
      if (n === number) {
        this.last = { number, scan, yamlClosedWithDots: start.yamlClosedWithDots };
        return this.last;
      }
    }
  }
}

export const markdownContextField = StateField.define<BlockCache>({
  create: (state) => new BlockCache(state.doc),
  update(cache, transaction) {
    if (transaction.docChanged) {
      let firstChanged = transaction.startState.doc.length;
      transaction.changes.iterChangedRanges((from) => { firstChanged = Math.min(firstChanged, from); });
      cache.update(transaction.startState.doc, transaction.newDoc, firstChanged);
    }
    return cache;
  },
});

const hostZones: ReadonlyArray<[Zone, RegExp]> = [
  ["metadata", /^(?:hmd-frontmatter|Frontmatter|YAMLFrontMatter)$/],
  ["code", /^(?:hmd-codeblock|hmd-indented-code|inline-code|(?:line-)?HyperMD-codeblock(?:-begin|-end)?|FencedCode|CodeBlock|InlineCode|CodeText|CodeInfo)$/],
  ["math", /^(?:math|math-block|math-inline|formatting-math(?:-begin|-end)?|line-HyperMD-math.+|BlockMath|InlineMath)$/],
  ["templates", /^(?:comment|comment-start|comment-end|Comment|CommentBlock)$/],
  ["identifiers", /^(?:hashtag|blockid|formatting-hashtag|Hashtag|BlockID)$/],
  ["links", /^(?:hmd-internal-link|hmd-embed|hmd-barelink2|hmd-footnote(?:-url|-url-title)?|hmd-footref2|footref|url|hmd-html-begin|hmd-html-end|hmd-cdata-html|URL|Autolink|HTMLTag|LinkReference|LinkLabel|LinkTitle)$/],
  ["structure", /^(?:hmd-table-sep(?:-.*)?|formatting-(?:header(?:-\d+)?|list(?:-ol|-ul)?|quote|task|embed|link(?:-start|-end)?|target-change)|link-alias-pipe|HeaderMark|ListMark|QuoteMark|TaskMarker|TableDelimiter|LinkMark)$/],
];

/** Source and Live Preview share the Obsidian stream parser's underscore-joined names. */
export function markdownNodeZones(name: string): Zone[] {
  const tags = name.split("_");
  return hostZones.filter(([, pattern]) => tags.some((tag) => pattern.test(tag))).map(([zone]) => zone);
}

function overlaps(span: Span, from: number, to: number): boolean {
  return from === to
    ? (span.from < from || (span.from === from && (span.open === true || span.includesStart === true))) &&
      (from < span.to || (from === span.to && span.open === true))
    : span.from < to && from < span.to;
}

const address = /(?:^(?:https?|mailto|[a-z]):|^www\.|[\w.-]@[\w.-]|[\w.~:][\\/]|^[\\/~][\\/\w]|[\p{L}\d]\.[\p{L}\d])/iu;
const syntaxBoundary = /[`[\]{}$<>#\\*_~|\/=]/;

export function classifyMarkdownLine(
  text: string,
  scan: LineScan,
  request: ContextRequest,
  settings: Pick<PluginSettings, "bypassGroups" | "wikiAliasProse">,
  hostSpans: readonly Span[] = [],
): ContextDecision {
  const { from, to, boundary = "" } = request;
  if (from < 0 || to < from || to > text.length || !Number.isInteger(from) || !Number.isInteger(to)) return uncertain;
  const alias = settings.wikiAliasProse && scan.alias.some((span) => span.from <= from && to <= span.to);
  let identifier = false;
  for (const span of [...scan.spans, ...hostSpans]) {
    if (!overlaps(span, from, to)) continue;
    if (span.zone === "identifiers") identifier = true;
    if (span.zone === "structure") return { kind: "protected", zone: span.zone };
    if (settings.bypassGroups[span.zone] && !(alias && span.wiki)) {
      return { kind: "protected", zone: span.zone };
    }
  }

  let start = from;
  let end = to;
  const separator = /[\s<>()\[\]{}|`"'!,;?]/;
  while (start > 0 && !separator.test(text[start - 1])) start--;
  while (end < text.length && !separator.test(text[end])) end++;
  const fragment = text.slice(start, to) + boundary + text.slice(to, end);
  if (settings.bypassGroups.links && ((!identifier && address.test(fragment)) || boundary.includes("@"))) {
    return { kind: "protected", zone: "links" };
  }
  if (syntaxBoundary.test(boundary) || boundary.includes("@")) return { kind: "protected", zone: "structure" };
  return { kind: boundary === "." ? "defer-period" : "prose" };
}

/** Classify a document-backed token or insertion point and its proposed boundary. */
export function classifyMarkdownContext(state: EditorState, request: ContextRequest): ContextDecision {
  const { from, to, boundary } = request;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from ||
      to > state.doc.length || (boundary?.length ?? 0) > 2) return uncertain;
  const line = state.doc.lineAt(from);
  if (to > line.to) return uncertain;
  const cache = state.field(markdownContextField, false);
  if (!cache || !syntaxTreeAvailable(state, line.to)) return uncertain;
  const local = cache.read(state.doc, line.number);
  if (!local) return uncertain;

  const hostSpans: Span[] = [];
  let parseError = false;
  syntaxTree(state).iterate({
    from: Math.max(line.from, from - 1),
    to: Math.min(line.to, to + 1),
    enter(node) {
      if (node.type.isError && node.from <= to && node.to >= from) parseError = true;
      const wiki = /(?:^|_)(?:hmd-internal-link|hmd-embed)(?:_|$)/.test(node.name);
      for (const zone of markdownNodeZones(node.name)) {
        // The host stream parser only recognizes a closing "---".
        if (zone === "metadata" && local.yamlClosedWithDots) continue;
        hostSpans.push({ from: node.from - line.from, to: node.to - line.from, zone, wiki });
      }
    },
  });
  if (parseError) return uncertain;
  return classifyMarkdownLine(line.text, local.scan, { from: from - line.from, to: to - line.from, boundary },
    settingsFromState(state), hostSpans);
}
