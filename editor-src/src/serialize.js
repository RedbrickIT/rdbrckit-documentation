// Converts the editor's document (ProseMirror JSON) to Markdown that the
// site's kramdown (GFM) renderer understands.
import { CALLOUTS } from "./extensions.js";

const LIST_TYPES = ["bulletList", "orderedList", "taskList"];
const MARK_ORDER = ["link", "bold", "italic", "strike"];

/**
 * @param {object} page
 * @param {string} page.title
 * @param {string|number} [page.navOrder]
 * @param {boolean} [page.navExclude]
 * @param {object} page.doc  ProseMirror JSON
 * @param {(attrs: object) => string} [page.resolveImage]  maps an image to the src written to Markdown
 */
export function serializeDocument({ title, navOrder, navExclude, doc, resolveImage }) {
  const ctx = { resolveImage: resolveImage || ((attrs) => attrs.src || "") };
  const parts = [];

  const frontMatter = [];
  const order = String(navOrder ?? "").trim();
  if (order !== "" && Number.isFinite(Number(order))) frontMatter.push(`nav_order: ${Number(order)}`);
  if (navExclude) frontMatter.push("nav_exclude: true");
  if (frontMatter.length) parts.push(`---\n${frontMatter.join("\n")}\n---`);

  const cleanTitle = (title || "").replace(/\s+/g, " ").trim();
  if (cleanTitle) parts.push(`# ${escapeText(cleanTitle)}`);

  const body = blocks(doc?.content || [], ctx);
  if (body) parts.push(body);

  return parts.join("\n\n") + "\n";
}

// Blocks ---------------------------------------------------------------------

function blocks(nodes, ctx) {
  const out = [];
  let prev = null;
  for (const node of nodes) {
    const md = block(node, ctx);
    if (!md) continue;
    // Two lists of the same kind in a row would merge into one in Markdown.
    if (prev && LIST_TYPES.includes(node.type) && prev.type === node.type) out.push("<!-- -->");
    out.push(md);
    prev = node;
  }
  return out.join("\n\n");
}

function block(node, ctx) {
  switch (node.type) {
    case "paragraph": {
      const text = inline(node.content, ctx).replace(/^\s+/, "").replace(/\s+$/, "");
      return text ? escapeLineStart(text) : "";
    }
    case "heading": {
      const text = inline(node.content, ctx).trim();
      return text ? `${"#".repeat(node.attrs?.level || 2)} ${text}` : "";
    }
    case "blockquote": {
      const inner = blocks(node.content || [], ctx);
      if (!inner) return "";
      const quoted = prefixLines(inner, "> ", ">");
      const callout = node.attrs?.callout;
      return CALLOUTS.includes(callout) ? `${quoted}\n{: .${callout} }` : quoted;
    }
    case "bulletList":
      return list(node, ctx, () => "- ");
    case "orderedList": {
      const start = Number(node.attrs?.start) || 1;
      return list(node, ctx, (i) => `${start + i}. `);
    }
    case "taskList":
      return list(node, ctx, (i, item) => `- [${item.attrs?.checked ? "x" : " "}] `, 2);
    case "codeBlock": {
      const text = (node.content || []).map((n) => n.text || "").join("").replace(/\n+$/, "");
      const fence = fenceFor(text);
      const lang = (node.attrs?.language || "").trim().split(/\s+/)[0] || "";
      return `${fence}${lang}\n${text}\n${fence}`;
    }
    case "horizontalRule":
      return "---";
    case "image":
      return image(node.attrs || {}, ctx);
    case "table":
      return table(node, ctx);
    default:
      return node.content ? blocks(node.content, ctx) : "";
  }
}

function list(node, ctx, marker, fixedIndent) {
  return (node.content || [])
    .map((item, i) => {
      const m = marker(i, item);
      const indent = " ".repeat(fixedIndent ?? m.length);
      const lines = itemBody(item, ctx).split("\n");
      return lines.map((line, j) => (j === 0 ? m + line : line ? indent + line : "")).join("\n").replace(/\s+$/, "");
    })
    .join("\n");
}

function itemBody(item, ctx) {
  let out = "";
  let prev = null;
  for (const child of item.content || []) {
    const md = block(child, ctx);
    if (!md) continue;
    if (out) {
      // Keep lists tight: a nested list sits right under its paragraph.
      out += LIST_TYPES.includes(child.type) && prev?.type === "paragraph" ? "\n" : "\n\n";
    }
    out += md;
    prev = child;
  }
  return out;
}

function table(node, ctx) {
  const rows = (node.content || []).map((row) => (row.content || []).map((cell) => tableCell(cell, ctx)));
  if (!rows.length) return "";
  const cols = Math.max(...rows.map((r) => r.length));
  const line = (cells) => {
    const padded = [...cells];
    while (padded.length < cols) padded.push("");
    return `| ${padded.join(" | ")} |`;
  };
  return [line(rows[0]), `|${" --- |".repeat(cols)}`, ...rows.slice(1).map(line)].join("\n");
}

// Table cells can only hold inline content in Markdown, so blocks are joined with <br>.
function tableCell(cell, ctx) {
  const parts = [];
  const visit = (n) => {
    if (n.type === "image") parts.push(image(n.attrs || {}, ctx));
    else if (n.type === "paragraph" || n.type === "heading") parts.push(inline(n.content, ctx).trim());
    else if (n.type === "codeBlock") parts.push(codeSpan((n.content || []).map((t) => t.text || "").join(" ")));
    else (n.content || []).forEach(visit);
  };
  (cell.content || []).forEach(visit);
  return parts.filter(Boolean).join("<br>").replace(/\n/g, " ");
}

function image(attrs, ctx) {
  const src = encodeUrl(ctx.resolveImage(attrs));
  if (!src) return "";
  const alt = (attrs.alt || "").replace(/[\\\[\]]/g, "\\$&");
  const title = attrs.title ? ` "${attrs.title.replace(/"/g, '\\"')}"` : "";
  return `![${alt}](${src}${title})`;
}

// Inline content --------------------------------------------------------------

function inline(nodes = [], ctx) {
  const runs = [];
  for (const n of nodes || []) {
    const marks = n.marks || [];
    if (n.type === "text") {
      const last = runs[runs.length - 1];
      if (last && last.text != null && sameMarks(last.marks, marks)) last.text += n.text;
      else runs.push({ text: n.text, marks });
    } else if (n.type === "hardBreak") {
      runs.push({ raw: "<br>", marks });
    } else if (n.type === "image") {
      runs.push({ raw: image(n.attrs || {}, ctx), marks: [] });
    }
  }

  let out = "";
  const stack = [];

  // Close marks down to depth k, keeping trailing spaces outside the delimiters.
  const closeTo = (k) => {
    if (stack.length <= k) return;
    const ws = out.match(/\s*$/)[0];
    out = out.slice(0, out.length - ws.length);
    while (stack.length > k) out += closeDelim(stack.pop());
    out += ws;
  };

  for (const run of runs) {
    const atomic = run.marks.find((m) => m.type === "code" || m.type === "kbd");
    const marks = run.marks
      .filter((m) => MARK_ORDER.includes(m.type))
      .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type));

    let k = 0;
    while (k < stack.length && k < marks.length && sameMark(stack[k], marks[k])) k++;
    closeTo(k);

    let body;
    if (run.raw != null) body = run.raw;
    else if (atomic?.type === "code") body = codeSpan(run.text);
    else if (atomic?.type === "kbd") body = `<kbd>${escapeHtml(run.text)}</kbd>`;
    else body = escapeText(run.text);

    if (k < marks.length) {
      // Spaces next to an opening delimiter break emphasis, so emit them first.
      const lead = run.raw == null && !atomic ? body.match(/^\s*/)[0] : "";
      out += lead;
      body = body.slice(lead.length);
      if (!body) continue;
      for (let i = k; i < marks.length; i++) {
        out += openDelim(marks[i]);
        stack.push(marks[i]);
      }
    }
    out += body;
  }
  closeTo(0);
  return out;
}

function openDelim(mark) {
  switch (mark.type) {
    case "link": return "[";
    case "bold": return "**";
    case "italic": return "*";
    case "strike": return "~~";
    default: return "";
  }
}

function closeDelim(mark) {
  switch (mark.type) {
    case "link": return `](${encodeUrl(mark.attrs?.href || "")})`;
    case "bold": return "**";
    case "italic": return "*";
    case "strike": return "~~";
    default: return "";
  }
}

function sameMark(a, b) {
  return a.type === b.type && (a.type !== "link" || a.attrs?.href === b.attrs?.href);
}

function sameMarks(a = [], b = []) {
  return a.length === b.length && a.every((m) => b.some((n) => sameMark(m, n)));
}

// Escaping --------------------------------------------------------------------

// Escapes characters kramdown would otherwise treat as formatting.
export function escapeText(text) {
  return text
    .replace(/&(?=#?\w+;)/g, "&amp;")
    .replace(/[\\`*_\[\]<>|]/g, "\\$&")
    .replace(/\{(?=:)/g, "\\{")
    .replace(/\$\$/g, "\\$\\$")
    .replace(/--/g, "-\\-")
    .replace(/~~/g, "&#126;&#126;")
    .replace(/ /g, "&nbsp;");
}

function escapeLineStart(text) {
  return text
    .replace(/^(#|=|\+|-|:|\^)/, "\\$1")
    .replace(/^(\d+)([.)])(?=\s|$)/, "$1\\$2");
}

function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function codeSpan(text) {
  const longest = Math.max(0, ...(text.match(/`+/g) || []).map((s) => s.length));
  const ticks = "`".repeat(longest + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${ticks}${pad}${text}${pad}${ticks}`;
}

function fenceFor(text) {
  const longest = Math.max(0, ...(text.match(/^`{3,}/gm) || []).map((s) => s.length));
  return "`".repeat(Math.max(3, longest + 1));
}

function encodeUrl(url) {
  return String(url).trim().replace(/ /g, "%20").replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/</g, "%3C").replace(/>/g, "%3E");
}

function prefixLines(text, prefix, emptyPrefix) {
  return text.split("\n").map((l) => (l ? prefix + l : emptyPrefix)).join("\n");
}
