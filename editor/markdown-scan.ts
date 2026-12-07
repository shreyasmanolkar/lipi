import type { BypassGroup } from "../settings.ts";

export type Zone = BypassGroup | "structure";
export interface Span {
  from: number;
  to: number;
  zone: Zone;
  open?: boolean;
  wiki?: boolean;
  includesStart?: boolean;
}
interface Delimiter {
  close: string;
  zone: BypassGroup;
}
export type Block =
  | (Delimiter & { kind: "frontmatter" | "fence" | "delimited" })
  | { kind: "destination"; depth: number; quote: string }
  | { kind: "html"; quote: string }
  | { kind: "reference" };
export interface LineScan {
  spans: Span[];
  alias: Span[];
  next?: Block;
  yamlDotsEnd?: boolean;
}

const containers = /^(?: {0,3}>[ \t]?)*(?: {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+)?/;
const structure = /^(?: {0,3}#{1,6}(?=\s|$)|\[[ xX-]\](?=\s|$))/;
const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const reference = /^ {0,3}\[(?:\\.|[^\]\\])+\]:/;
const definitionStart = /^ {0,3}\[\^/;
const tableRule = /^\s*\|?\s*:?-+:?(?:\s*\|\s*:?-+:?)*\s*\|\s*$/;
const delimiters: Record<string, Delimiter> = {
  "<!--": { close: "-->", zone: "templates" },
  "%%": { close: "%%", zone: "templates" },
  "<%": { close: "%>", zone: "templates" },
  "{{": { close: "}}", zone: "templates" },
  "$$": { close: "$$", zone: "math" },
  "\\(": { close: "\\)", zone: "math" },
  "\\[": { close: "\\]", zone: "math" },
};
const openers = /<!--|%%|<%|\{\{|\$\$|\\[([]/y;

function closing(text: string, close: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    if (text.startsWith(close, i)) return i + close.length;
    if (text[i] === "\\") i++;
  }
  return -1;
}

function codeEnd(text: string, from: number, length: number): number {
  for (let i = from; i < text.length; i++) {
    if (text[i] !== "`") continue;
    let end = i + 1;
    while (text[end] === "`") end++;
    if (end - i === length) return end;
    i = end - 1;
  }
  return -1;
}

function linkEnd(text: string, from: number, block: Extract<Block, { kind: "destination" | "html" }>) {
  let quote = block.quote;
  let depth = block.kind === "destination" ? block.depth : 0;
  for (let i = from; i < text.length; i++) {
    const char = text[i];
    if (char === "\\" && block.kind === "destination") {
      i++;
    } else if (quote) {
      if (char === quote) quote = "";
    } else if (block.kind === "html") {
      if (char === '"' || char === "'") quote = char;
      if (char === ">") return { end: i + 1 };
    } else if ((char === "'" || char === '"') && (i === 0 || /\s/.test(text[i - 1]))) {
      quote = char;
    } else if (char === "<") {
      quote = ">";
    } else if (char === "(") {
      depth++;
    } else if (char === ")") {
      depth--;
      if (depth === 0) return { end: i + 1 };
    }
  }
  const next: Block = block.kind === "html" ? { kind: "html", quote } : { kind: "destination", depth, quote };
  return { end: -1, next };
}

export function scanMarkdownLine(text: string, lineNumber: number, incoming?: Block, inline = false): LineScan {
  const spans: Span[] = [];
  const alias: Span[] = [];
  const result: LineScan = { spans, alias };
  let i = 0;
  const mark = (from: number, end: number, zone: Zone, wiki = false, includesStart = false) => {
    spans.push({ from, to: end < 0 ? text.length : end, zone, open: end < 0, wiki, includesStart });
    return end < 0 ? text.length : end;
  };

  const prefix = containers.exec(text)![0].length;
  const content = text.slice(prefix);
  if (incoming?.kind === "frontmatter") {
    const closed = /^(?:---|\.\.\.)[ \t]*$/.test(text);
    mark(0, -1, "metadata");
    if (!closed) result.next = incoming;
    result.yamlDotsEnd = closed && text.startsWith("...");
    return result;
  }
  if (lineNumber === 1 && /^\uFEFF?---[ \t]*$/.test(text)) {
    mark(0, -1, "metadata");
    result.next = { kind: "frontmatter", close: "---", zone: "metadata" };
    return result;
  }
  const fenceMatch = fence.exec(content);
  if (incoming?.kind === "fence") {
    const run = fenceMatch?.[1] ?? "";
    const closed = run.startsWith(incoming.close) && !fenceMatch?.[2].trim();
    mark(0, -1, "code");
    if (!closed) result.next = incoming;
    return result;
  }
  if (incoming?.kind === "reference") {
    if (/^[ \t]+\S/.test(text)) {
      mark(0, -1, "links");
      result.next = incoming;
      return result;
    }
    incoming = undefined;
  }
  if (incoming?.kind === "html" || incoming?.kind === "destination") {
    if (incoming.kind === "html" || content.trim()) {
      const { end, next } = linkEnd(text, 0, incoming);
      i = mark(0, end, "links", false, true);
      result.next = next;
      if (next) return result;
    }
  } else if (incoming) {
    const end = closing(text, incoming.close, 0);
    i = mark(0, end, incoming.zone, false, true);
    if (end < 0) {
      result.next = incoming;
      return result;
    }
  } else if (!inline) {
    if (fenceMatch && (fenceMatch[1][0] === "~" || !fenceMatch[2].includes("`"))) {
      mark(0, -1, "code");
      result.next = { kind: "fence", close: fenceMatch[1], zone: "code" };
      return result;
    }
    if (/^(?: {4}| {0,3}\t)/.test(content)) {
      mark(prefix, -1, "code");
      return result;
    }
    if (reference.test(content)) {
      mark(prefix, -1, "links");
      result.next = { kind: "reference" };
      return result;
    }
    if (definitionStart.test(content) && closing(content, "]", content.indexOf("[^") + 2) < 0) {
      mark(prefix, -1, "links");
      return result;
    }
    if (tableRule.test(content) || /^ {0,3}(?:={2,}|-{2,}|#{1,6}|[+*>-])[ \t]*$/.test(content)) {
      mark(0, -1, "structure");
      return result;
    }
    if (prefix) mark(0, prefix, "structure");
    const marker = structure.exec(content)?.[0];
    if (marker) mark(prefix, prefix + marker.length, "structure");
    i = prefix + (marker?.length ?? 0);
  }

  let labelDepth = 0;
  const wikiStart = /!?\[\[/y;
  const tag = /#[\p{L}\p{N}_/-]*|\^[\w-]*/uy;
  const html = /<(?:\/?[A-Za-z]|!|\?)/y;
  for (; i < text.length;) {
    const start = i;
    const char = text[i];
    openers.lastIndex = i;
    const opener = openers.exec(text)?.[0];
    if (opener) {
      const delimiter = delimiters[opener];
      const end = closing(text, delimiter.close, i + opener.length);
      i = mark(i, end, delimiter.zone);
      if (end < 0) result.next = { kind: "delimited", ...delimiter };
      continue;
    }
    if (char === "\\") {
      i += /[!-/:-@[-`{-~]/.test(text[i + 1] ?? "") ? 2 : 1;
      continue;
    }
    if (char === "`") {
      while (text[i] === "`") i++;
      i = mark(start, codeEnd(text, i, i - start), "code");
      continue;
    }
    if (char === "$") {
      i = mark(i, closing(text, "$", i + 1), "math");
      continue;
    }
    wikiStart.lastIndex = i;
    const wiki = wikiStart.exec(text)?.[0];
    if (wiki && !inline) {
      const target = i + wiki.length;
      const end = closing(text, "]]", target);
      const plainPipe = closing(text, "|", target);
      const tablePipe = /^\s*\|/.test(text) ? closing(text, "\\|", target) : -1;
      const pipe = tablePipe >= 0 && (plainPipe < 0 || tablePipe < plainPipe) ? tablePipe : plainPipe;
      if (pipe >= 0 && (end < 0 || pipe < end - 2)) {
        const aliasEnd = end < 0 ? text.length : end - 2;
        alias.push({ from: pipe, to: aliasEnd, zone: "links", open: end < 0 });
        for (const span of scanMarkdownLine(text.slice(pipe, aliasEnd), 0, undefined, true).spans) {
          spans.push({ ...span, from: span.from + pipe, to: span.to + pipe });
        }
      }
      i = mark(i, end, "links", true);
      continue;
    }
    if (char === "[" && text[i + 1] === "^") {
      i = mark(i, closing(text, "]", i + 2), "links");
      continue;
    }
    if (char === "[") {
      labelDepth++;
    } else if (char === "]" && labelDepth) {
      labelDepth--;
      if (text[i + 1] === "(" || text[i + 1] === "[") {
        const destination = text[i + 1] === "(";
        const { end, next } = destination
          ? linkEnd(text, i + 2, { kind: "destination", depth: 1, quote: "" })
          : { end: closing(text, "]", i + 2), next: undefined };
        result.next = next;
        i = mark(i + 1, end, "links");
        continue;
      }
    }
    html.lastIndex = i;
    if (html.test(text)) {
      const { end, next } = linkEnd(text, i + 1, { kind: "html", quote: "" });
      i = mark(i, end, "links");
      // Angle autolinks end at the line break. Quoted HTML attributes may continue.
      if (!/^<[a-z][a-z\d+.-]*:|^<[^\s<>]*@/i.test(text.slice(start))) result.next = next;
      continue;
    }
    tag.lastIndex = i;
    if (i === 0 || /[\s([>|]/.test(text[i - 1])) {
      const identifier = tag.exec(text)?.[0];
      if (identifier) {
        i = mark(i, i + identifier.length === text.length ? -1 : i + identifier.length, "identifiers");
        continue;
      }
    }
    if (char === "|" || char === ">" || char === "[" || char === "]") mark(i, i + 1, "structure");
    i++;
  }
  return result;
}
