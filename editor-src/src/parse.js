// Converts a Markdown file (as written for this site) into HTML the editor can load.
import { Marked } from "marked";
import { CALLOUTS } from "./extensions.js";

const marked = new Marked({ gfm: true, breaks: false });

/**
 * @param {string} source  Markdown text
 * @param {Map<string, {src: string, filename: string}>} [images]  images from an opened zip, keyed by path
 * @returns {{ title: string, navOrder: string, navExclude: boolean, html: string }}
 */
export function parseMarkdown(source, images = new Map()) {
  let src = source.replace(/\r\n?/g, "\n").replace(/^﻿/, "");

  // Front matter
  const meta = {};
  const fm = src.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (fm) {
    for (const line of fm[1].split("\n")) {
      const m = line.match(/^([\w-]+):\s*(.*?)\s*$/);
      if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
    src = src.slice(fm[0].length);
  }

  // Callouts: a "{: .note }" line straight after a quote becomes a marker inside the quote.
  const calloutLine = new RegExp(`^(\\s*)\\{:\\s*\\.(${CALLOUTS.join("|")})\\s*\\}\\s*$`);
  const lines = src.split("\n");
  for (let i = 1; i < lines.length; i++) {
    const m = lines[i].match(calloutLine);
    const prev = lines[i - 1].match(/^(\s*(?:>\s?)+)/);
    if (m && prev) lines[i] = `${prev[1].replace(/\s+$/, "")} <!--callout:${m[2]}-->`;
  }

  const template = document.createElement("template");
  template.innerHTML = marked.parse(lines.join("\n"));
  const root = template.content;

  // Apply callout markers
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const comments = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  for (const c of comments) {
    const m = c.data.trim().match(/^callout:(\w+)$/);
    if (!m) continue;
    const quote = c.parentElement?.closest("blockquote");
    if (quote) quote.classList.add(m[1]);
    c.remove();
  }

  // The first H1 is the page title; any other H1 becomes an H2.
  let title = "";
  root.querySelectorAll("h1").forEach((h1, i) => {
    if (i === 0) {
      title = h1.textContent.trim();
      h1.remove();
    } else {
      const h2 = document.createElement("h2");
      h2.innerHTML = h1.innerHTML;
      h1.replaceWith(h2);
    }
  });
  root.querySelectorAll("h5, h6").forEach((h) => {
    const h4 = document.createElement("h4");
    h4.innerHTML = h.innerHTML;
    h.replaceWith(h4);
  });

  // GitHub task lists -> the editor's task list markup
  root.querySelectorAll("li").forEach((li) => {
    const box = li.querySelector(":scope > input[type=checkbox], :scope > p:first-child > input[type=checkbox]");
    if (!box) return;
    li.setAttribute("data-type", "taskItem");
    li.setAttribute("data-checked", box.checked || box.hasAttribute("checked") ? "true" : "false");
    li.parentElement?.setAttribute("data-type", "taskList");
    const next = box.nextSibling;
    if (next?.nodeType === Node.TEXT_NODE) next.data = next.data.replace(/^\s+/, "");
    box.remove();
  });

  // Marked ends code blocks with a newline the editor would keep as a blank line.
  root.querySelectorAll("pre > code").forEach((code) => {
    code.textContent = code.textContent.replace(/\n$/, "");
  });

  // Images packaged in an opened zip
  root.querySelectorAll("img").forEach((img) => {
    const path = normalisePath(img.getAttribute("src") || "");
    const found = images.get(path);
    if (found) {
      img.setAttribute("src", found.src);
      img.setAttribute("data-filename", found.filename);
    }
  });

  const container = document.createElement("div");
  container.appendChild(root);

  return {
    title,
    navOrder: meta.nav_order ?? "",
    navExclude: meta.nav_exclude === "true",
    html: container.innerHTML,
  };
}

export function normalisePath(path) {
  try {
    path = decodeURIComponent(path);
  } catch (_) {
    /* leave as is */
  }
  return path.replace(/^\.\//, "").replace(/^\/+/, "");
}
