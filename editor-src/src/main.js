import { Editor, Extension } from "@tiptap/core";
import {
  createElement,
  Undo2, Redo2, Bold, Italic, Strikethrough, Code, Keyboard, Link, List, ListOrdered, ListTodo,
  IndentDecrease, IndentIncrease, Quote, Info, SquareCode, Table, Image, Minus,
  BetweenHorizontalStart, BetweenHorizontalEnd, BetweenVerticalStart, BetweenVerticalEnd,
  TableRowsSplit, TableColumnsSplit, Trash2, Unlink, Pencil, ExternalLink, Replace,
} from "lucide";
import { buildExtensions, CALLOUTS } from "./extensions.js";
import { parseMarkdown } from "./parse.js";
import { buildExport, exportBlob, downloadBlob, hasEmbeddedImages, readOpenedFile, readFileAsDataUrl, slugify, drafts } from "./files.js";

const $ = (sel) => document.querySelector(sel);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const els = {
  toolbar: $("#toolbar"),
  context: $("#context-bar"),
  title: $("#doc-title"),
  fileName: $("#file-name"),
  navOrder: $("#nav-order"),
  navExclude: $("#nav-exclude"),
  download: $("#btn-download"),
  copy: $("#btn-copy"),
  exportHint: $("#export-hint"),
  saveStatus: $("#save-status"),
  markdown: $("#markdown-output"),
  openInput: $("#open-input"),
  imageInput: $("#image-input"),
  linkDialog: $("#link-dialog"),
  imageDialog: $("#image-dialog"),
};

// Editor ----------------------------------------------------------------------

const Shortcuts = Extension.create({
  name: "docShortcuts",
  addKeyboardShortcuts() {
    return {
      "Mod-k": () => {
        openLinkDialog();
        return true;
      },
    };
  },
});

const editor = new Editor({
  element: $("#editor"),
  extensions: [...buildExtensions(), Shortcuts],
  editorProps: {
    attributes: { class: "prose doc-prose", "aria-label": "Page content", spellcheck: "true" },
    handlePaste(view, event) {
      const files = imageFiles(event.clipboardData?.files);
      if (!files.length) return false;
      event.preventDefault();
      insertImageFiles(files);
      return true;
    },
    handleDrop(view, event, slice, moved) {
      if (moved) return false;
      const files = imageFiles(event.dataTransfer?.files);
      if (!files.length) return false;
      event.preventDefault();
      const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
      insertImageFiles(files, pos);
      return true;
    },
  },
  onTransaction: () => scheduleUiUpdate(),
  onUpdate: () => {
    scheduleSave();
    scheduleMarkdown();
  },
});

// For debugging from the browser console.
window.__docEditor = { editor, markdown: () => currentExport().markdown };

function imageFiles(list) {
  return [...(list || [])].filter((f) => f.type.startsWith("image/"));
}

async function insertImageFiles(files, pos) {
  for (const file of files) {
    const src = await readFileAsDataUrl(file);
    const node = { type: "image", attrs: { src, alt: "", filename: file.name } };
    const chain = editor.chain().focus();
    (pos != null ? chain.insertContentAt(pos, node) : chain.insertContent(node)).run();
  }
}

// Page state --------------------------------------------------------------------

function pageFileName() {
  return slugify(els.fileName.value.trim() || els.title.value);
}

function pageState() {
  return {
    title: els.title.value,
    fileName: pageFileName(),
    navOrder: els.navOrder.value,
    navExclude: els.navExclude.checked,
    doc: editor.getJSON(),
  };
}

function currentExport() {
  return buildExport(pageState());
}

function resizeTitle() {
  els.title.style.height = "auto";
  els.title.style.height = `${els.title.scrollHeight}px`;
}

function updateFileNamePlaceholder() {
  els.fileName.placeholder = slugify(els.title.value);
}

els.title.addEventListener("input", () => {
  if (els.title.value.includes("\n")) els.title.value = els.title.value.replace(/\n+/g, " ");
  resizeTitle();
  updateFileNamePlaceholder();
  scheduleSave();
  scheduleMarkdown();
});
els.title.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || (e.key === "ArrowDown" && els.title.selectionStart === els.title.value.length)) {
    e.preventDefault();
    editor.commands.focus("start");
  }
});
for (const el of [els.fileName, els.navOrder, els.navExclude]) {
  el.addEventListener("input", () => {
    scheduleSave();
    scheduleMarkdown();
  });
}
els.fileName.addEventListener("blur", () => {
  if (els.fileName.value.trim()) els.fileName.value = slugify(els.fileName.value);
});
window.addEventListener("resize", resizeTitle);

// Keep the side panel below the toolbar as the context bar appears and disappears.
new ResizeObserver(([entry]) => {
  document.body.style.setProperty("--toolbar-height", `${Math.ceil(entry.target.getBoundingClientRect().height)}px`);
}).observe(document.querySelector(".editor-toolbar-wrap"));

// Clicking the empty space around the text puts the cursor in the editor.
document.querySelector(".editor-page-sheet").addEventListener("mousedown", (e) => {
  if (e.target.classList.contains("editor-page-sheet")) {
    e.preventDefault();
    editor.commands.focus("end");
  }
});

// Toolbar -------------------------------------------------------------------------

function keyLabel(shortcut) {
  return shortcut
    .replace("Mod-", isMac ? "⌘" : "Ctrl+")
    .replace("Shift-", isMac ? "⇧" : "Shift+")
    .replace("Alt-", isMac ? "⌥" : "Alt+")
    .replace(/-?([a-z0-9])$/i, (_, k) => k.toUpperCase());
}

function icon(node) {
  const svg = createElement(node);
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("aria-hidden", "true");
  return svg;
}

function button({ icon: iconNode, label, text, shortcut, onClick, className = "tb-btn" }) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.setAttribute("aria-label", label);
  b.dataset.tooltip = shortcut ? `${label}  ${keyLabel(shortcut)}` : label;
  if (iconNode) b.appendChild(icon(iconNode));
  if (text) {
    const span = document.createElement("span");
    span.textContent = text;
    b.appendChild(span);
  }
  // Keep the editor's selection when clicking toolbar buttons.
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", onClick);
  return b;
}

function group(...children) {
  const g = document.createElement("div");
  g.className = "tb-group";
  children.forEach((c) => g.appendChild(c));
  return g;
}

const chain = () => editor.chain().focus();
const inList = () => ["listItem", "taskItem"].find((t) => editor.isActive(t));

const tools = [
  { id: "undo", icon: Undo2, label: "Undo", shortcut: "Mod-z", run: () => chain().undo().run(), enabled: () => editor.can().undo() },
  { id: "redo", icon: Redo2, label: "Redo", shortcut: "Mod-Shift-z", run: () => chain().redo().run(), enabled: () => editor.can().redo() },
  "|",
  "block",
  "|",
  { id: "bold", icon: Bold, label: "Bold", shortcut: "Mod-b", run: () => chain().toggleBold().run(), active: () => editor.isActive("bold") },
  { id: "italic", icon: Italic, label: "Italic", shortcut: "Mod-i", run: () => chain().toggleItalic().run(), active: () => editor.isActive("italic") },
  { id: "strike", icon: Strikethrough, label: "Strikethrough", shortcut: "Mod-Shift-s", run: () => chain().toggleStrike().run(), active: () => editor.isActive("strike") },
  { id: "code", icon: Code, label: "Inline code", shortcut: "Mod-e", run: () => chain().toggleCode().run(), active: () => editor.isActive("code") },
  { id: "kbd", icon: Keyboard, label: "Keyboard key", shortcut: "Mod-Shift-k", run: () => chain().toggleKbd().run(), active: () => editor.isActive("kbd") },
  { id: "link", icon: Link, label: "Link", shortcut: "Mod-k", run: () => openLinkDialog(), active: () => editor.isActive("link") },
  "|",
  { id: "bullet", icon: List, label: "Bulleted list", shortcut: "Mod-Shift-8", run: () => chain().toggleBulletList().run(), active: () => editor.isActive("bulletList") },
  { id: "ordered", icon: ListOrdered, label: "Numbered list", shortcut: "Mod-Shift-7", run: () => chain().toggleOrderedList().run(), active: () => editor.isActive("orderedList") },
  { id: "task", icon: ListTodo, label: "Checklist", shortcut: "Mod-Shift-9", run: () => chain().toggleTaskList().run(), active: () => editor.isActive("taskList") },
  { id: "outdent", icon: IndentDecrease, label: "Decrease indent", shortcut: "Shift-Tab", run: () => chain().liftListItem(inList()).run(), enabled: () => !!inList() && editor.can().liftListItem(inList()) },
  { id: "indent", icon: IndentIncrease, label: "Increase indent", shortcut: "Tab", run: () => chain().sinkListItem(inList()).run(), enabled: () => !!inList() && editor.can().sinkListItem(inList()) },
  "|",
  { id: "quote", icon: Quote, label: "Quote", shortcut: "Mod-Shift-b", run: toggleQuote, active: () => editor.isActive("blockquote") && !currentCallout() },
  { id: "callout", icon: Info, label: "Callout (note, tip or warning)", run: toggleCallout, active: () => !!currentCallout() },
  { id: "codeBlock", icon: SquareCode, label: "Code block", shortcut: "Mod-Alt-c", run: () => chain().toggleCodeBlock().run(), active: () => editor.isActive("codeBlock") },
  "|",
  { id: "table", icon: Table, label: "Insert table", run: () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), enabled: () => !editor.isActive("table") },
  { id: "image", icon: Image, label: "Insert image", run: () => openImageDialog() },
  { id: "hr", icon: Minus, label: "Divider", run: () => chain().setHorizontalRule().run() },
];

const toolButtons = new Map();
let blockSelect;

(function buildToolbar() {
  let current = [];
  const flush = () => {
    if (current.length) els.toolbar.appendChild(group(...current));
    current = [];
  };
  for (const t of tools) {
    if (t === "|") {
      flush();
      continue;
    }
    if (t === "block") {
      blockSelect = document.createElement("select");
      blockSelect.className = "tb-select";
      blockSelect.setAttribute("aria-label", "Text style");
      blockSelect.innerHTML = `
        <option value="paragraph">Paragraph</option>
        <option value="2">Heading 2</option>
        <option value="3">Heading 3</option>
        <option value="4">Heading 4</option>
        <option value="code" hidden>Code block</option>`;
      blockSelect.addEventListener("change", () => {
        const v = blockSelect.value;
        if (v === "paragraph") chain().setParagraph().run();
        else if (v !== "code") chain().setHeading({ level: Number(v) }).run();
      });
      current.push(blockSelect);
      continue;
    }
    const b = button({ icon: t.icon, label: t.label, shortcut: t.shortcut, onClick: t.run });
    if (t.active) b.setAttribute("aria-pressed", "false");
    toolButtons.set(t, b);
    current.push(b);
  }
  flush();
})();

function currentCallout() {
  if (!editor.isActive("blockquote")) return null;
  const callout = editor.getAttributes("blockquote").callout;
  return CALLOUTS.includes(callout) ? callout : null;
}

function toggleQuote() {
  if (editor.isActive("blockquote") && currentCallout()) {
    chain().updateAttributes("blockquote", { callout: null }).run();
  } else {
    chain().toggleBlockquote().run();
  }
}

function toggleCallout() {
  if (currentCallout()) chain().lift("blockquote").run();
  else if (editor.isActive("blockquote")) chain().updateAttributes("blockquote", { callout: "note" }).run();
  else chain().wrapIn("blockquote").updateAttributes("blockquote", { callout: "note" }).run();
}

// Context bar (table, code block, quote, image and link options) -----------------

function contextGroup(label) {
  const g = document.createElement("div");
  g.className = "ctx-group";
  g.hidden = true;
  const l = document.createElement("span");
  l.className = "ctx-label";
  l.textContent = label;
  g.appendChild(l);
  els.context.appendChild(g);
  return g;
}

const ctx = {};

ctx.table = contextGroup("Table");
[
  { icon: BetweenHorizontalStart, label: "Add row above", run: () => chain().addRowBefore().run() },
  { icon: BetweenHorizontalEnd, label: "Add row below", run: () => chain().addRowAfter().run() },
  { icon: BetweenVerticalStart, label: "Add column left", run: () => chain().addColumnBefore().run() },
  { icon: BetweenVerticalEnd, label: "Add column right", run: () => chain().addColumnAfter().run() },
  { icon: TableRowsSplit, label: "Delete row", run: () => chain().deleteRow().run() },
  { icon: TableColumnsSplit, label: "Delete column", run: () => chain().deleteColumn().run() },
  { icon: Trash2, label: "Delete table", run: () => chain().deleteTable().run() },
].forEach((t) => ctx.table.appendChild(button({ icon: t.icon, label: t.label, onClick: t.run })));

ctx.code = contextGroup("Language");
const langInput = document.createElement("input");
langInput.className = "ctx-input";
langInput.setAttribute("list", "code-languages");
langInput.placeholder = "e.g. bash";
langInput.setAttribute("aria-label", "Code block language");
langInput.spellcheck = false;
const langList = document.createElement("datalist");
langList.id = "code-languages";
langList.innerHTML = ["bash", "shell", "powershell", "batch", "json", "yaml", "xml", "html", "css", "javascript", "typescript", "python", "ruby", "sql", "plaintext"]
  .map((l) => `<option value="${l}">`)
  .join("");
ctx.code.append(langInput, langList);
langInput.addEventListener("input", () => {
  editor.chain().updateAttributes("codeBlock", { language: langInput.value.trim() || null }).run();
});

ctx.quote = contextGroup("Style");
const quoteStyles = [
  { value: null, text: "Quote" },
  ...CALLOUTS.map((c) => ({ value: c, text: c[0].toUpperCase() + c.slice(1) })),
];
const quoteButtons = quoteStyles.map((s) => {
  const b = button({
    label: `${s.text} style`,
    text: s.text,
    className: `seg-btn${s.value ? ` seg-${s.value}` : ""}`,
    onClick: () => chain().updateAttributes("blockquote", { callout: s.value }).run(),
  });
  b.dataset.value = s.value || "";
  ctx.quote.appendChild(b);
  return b;
});

ctx.image = contextGroup("Alt text");
const altInput = document.createElement("input");
altInput.className = "ctx-input ctx-input-wide";
altInput.placeholder = "Describe the image";
altInput.setAttribute("aria-label", "Image alt text");
altInput.addEventListener("input", () => {
  editor.chain().updateAttributes("image", { alt: altInput.value }).run();
});
ctx.image.append(
  altInput,
  button({ icon: Replace, label: "Replace image", onClick: () => openImageDialog({ replace: true }) }),
  button({ icon: Trash2, label: "Remove image", onClick: () => chain().deleteSelection().run() }),
);

ctx.link = contextGroup("Link");
const linkHref = document.createElement("a");
linkHref.className = "ctx-link";
linkHref.target = "_blank";
linkHref.rel = "noopener";
ctx.link.append(
  linkHref,
  button({ icon: Pencil, label: "Edit link", onClick: () => openLinkDialog() }),
  button({ icon: ExternalLink, label: "Open link in a new tab", onClick: () => window.open(editor.getAttributes("link").href, "_blank", "noopener") }),
  button({ icon: Unlink, label: "Remove link", onClick: () => chain().extendMarkRange("link").unsetLink().run() }),
);

// UI state updates ----------------------------------------------------------------

let uiPending = false;
function scheduleUiUpdate() {
  if (uiPending) return;
  uiPending = true;
  setTimeout(() => {
    uiPending = false;
    updateUi();
  }, 0);
}

function updateUi() {
  for (const [t, b] of toolButtons) {
    if (t.active) {
      const on = !!t.active();
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", String(on));
    }
    if (t.enabled) b.disabled = !t.enabled();
  }

  if (editor.isActive("codeBlock")) blockSelect.value = "code";
  else {
    const level = [2, 3, 4].find((l) => editor.isActive("heading", { level: l }));
    blockSelect.value = level ? String(level) : "paragraph";
  }

  const selectedNode = editor.state.selection.node;
  const imageSelected = selectedNode?.type.name === "image";

  ctx.table.hidden = !editor.isActive("table");
  ctx.code.hidden = !editor.isActive("codeBlock");
  ctx.quote.hidden = !editor.isActive("blockquote");
  ctx.image.hidden = !imageSelected;
  ctx.link.hidden = !editor.isActive("link");

  if (!ctx.code.hidden && document.activeElement !== langInput) {
    langInput.value = editor.getAttributes("codeBlock").language || "";
  }
  if (!ctx.quote.hidden) {
    const current = currentCallout() || "";
    quoteButtons.forEach((b) => b.classList.toggle("is-active", b.dataset.value === current));
  }
  if (imageSelected && document.activeElement !== altInput) altInput.value = selectedNode.attrs.alt || "";
  if (!ctx.link.hidden) {
    const href = editor.getAttributes("link").href || "";
    linkHref.textContent = href;
    linkHref.href = href;
  }

  els.context.hidden = [ctx.table, ctx.code, ctx.quote, ctx.image, ctx.link].every((g) => g.hidden);
}

// Link dialog ----------------------------------------------------------------------

function openLinkDialog() {
  const form = els.linkDialog.querySelector("form");
  const hrefInput = form.elements.href;
  const textInput = form.elements.text;
  const textField = form.querySelector("[data-link-text]");
  const removeBtn = form.querySelector("[data-link-remove]");

  const isLink = editor.isActive("link");
  if (isLink) editor.chain().extendMarkRange("link").run();
  const { empty } = editor.state.selection;

  hrefInput.value = isLink ? editor.getAttributes("link").href || "" : "";
  textInput.value = "";
  textField.hidden = !empty || isLink;
  removeBtn.hidden = !isLink;

  els.linkDialog.onsubmit = (e) => {
    e.preventDefault();
    const href = hrefInput.value.trim();
    if (!href) return;
    if (!textField.hidden) {
      const text = textInput.value.trim() || href;
      chain().insertContent({ type: "text", text, marks: [{ type: "link", attrs: { href } }] }).run();
    } else {
      chain().extendMarkRange("link").setLink({ href }).run();
    }
    els.linkDialog.close();
  };
  removeBtn.onclick = () => {
    chain().extendMarkRange("link").unsetLink().run();
    els.linkDialog.close();
  };

  els.linkDialog.showModal();
  hrefInput.focus();
  hrefInput.select();
}

// Image dialog ----------------------------------------------------------------------

let pendingImage = null;

function openImageDialog({ replace = false } = {}) {
  const form = els.imageDialog.querySelector("form");
  const preview = form.querySelector("[data-preview]");
  const label = form.querySelector("[data-dropzone-label]");
  const current = replace ? editor.state.selection.node?.attrs : null;

  pendingImage = null;
  preview.hidden = true;
  preview.removeAttribute("src");
  label.hidden = false;
  form.elements.url.value = "";
  form.elements.alt.value = current?.alt || "";
  form.querySelector(".dialog-title").textContent = replace ? "Replace image" : "Insert image";
  form.querySelector('[type="submit"]').textContent = replace ? "Replace" : "Insert";

  els.imageDialog.onsubmit = (e) => {
    e.preventDefault();
    const url = form.elements.url.value.trim();
    const alt = form.elements.alt.value.trim();
    let attrs;
    if (pendingImage) attrs = { src: pendingImage.src, alt, filename: pendingImage.filename };
    else if (url) attrs = { src: url, alt, filename: null };
    else return;
    chain().insertContent({ type: "image", attrs }).run();
    els.imageDialog.close();
  };

  els.imageDialog.showModal();
}

async function setPendingImage(file) {
  if (!file || !file.type.startsWith("image/")) return;
  const form = els.imageDialog.querySelector("form");
  const preview = form.querySelector("[data-preview]");
  pendingImage = { src: await readFileAsDataUrl(file), filename: file.name };
  preview.src = pendingImage.src;
  preview.hidden = false;
  form.querySelector("[data-dropzone-label]").hidden = true;
  form.elements.url.value = "";
}

(function wireImageDialog() {
  const zone = els.imageDialog.querySelector("[data-dropzone]");
  zone.addEventListener("click", () => els.imageInput.click());
  zone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      els.imageInput.click();
    }
  });
  zone.addEventListener("dragover", (e) => {
    e.preventDefault();
    zone.classList.add("is-over");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("is-over");
    setPendingImage(imageFiles(e.dataTransfer?.files)[0]);
  });
  els.imageInput.addEventListener("change", () => {
    setPendingImage(els.imageInput.files[0]);
    els.imageInput.value = "";
  });
})();

document.querySelectorAll("dialog [data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
document.querySelectorAll("dialog").forEach((d) => {
  d.addEventListener("click", (e) => {
    if (e.target === d) d.close();
  });
  d.addEventListener("close", () => editor.commands.focus());
});

// Panel tabs and Markdown preview -------------------------------------------------

const tabs = [
  { tab: $("#tab-page"), panel: $("#panel-page") },
  { tab: $("#tab-markdown"), panel: $("#panel-markdown") },
];
tabs.forEach(({ tab, panel }) => {
  tab.addEventListener("click", () => {
    tabs.forEach((t) => {
      const on = t.tab === tab;
      t.tab.classList.toggle("is-active", on);
      t.tab.setAttribute("aria-selected", String(on));
      t.panel.hidden = !on;
    });
    if (panel.id === "panel-markdown") updateMarkdown();
  });
});

let mdTimer = 0;
function scheduleMarkdown() {
  clearTimeout(mdTimer);
  mdTimer = setTimeout(updateMarkdown, 150);
}

function updateMarkdown() {
  const doc = editor.getJSON();
  const embedded = hasEmbeddedImages(doc);
  const name = pageFileName();
  els.download.textContent = embedded ? "Download .zip" : "Download .md";
  els.exportHint.textContent = embedded
    ? `The page has images, so you'll get a zip with ${name}.md and an images folder. Unzip it into the folder under docs/ where the page belongs.`
    : `Save ${name}.md in the folder under docs/ where the page belongs, e.g. docs/onboarding/.`;
  if (!$("#panel-markdown").hidden) els.markdown.textContent = currentExport().markdown;
}

// Export ------------------------------------------------------------------------------

els.download.addEventListener("click", () => {
  const { blob, name } = exportBlob(pageState());
  downloadBlob(blob, name);
});

els.copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(currentExport().markdown);
    flashStatus(hasEmbeddedImages(editor.getJSON()) ? "Copied. Download the .zip to get the image files too." : "Markdown copied.");
  } catch (_) {
    flashStatus("Couldn't copy. Use the Markdown tab and copy from there.");
  }
});

// Drafts ----------------------------------------------------------------------------

let saveTimer = 0;
function scheduleSave() {
  clearTimeout(saveTimer);
  els.saveStatus.textContent = "Saving draft…";
  saveTimer = setTimeout(saveDraft, 500);
}

async function saveDraft() {
  try {
    await drafts.save({
      title: els.title.value,
      fileName: els.fileName.value,
      navOrder: els.navOrder.value,
      navExclude: els.navExclude.checked,
      doc: editor.getJSON(),
      savedAt: Date.now(),
    });
    const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    els.saveStatus.textContent = `Draft saved in this browser at ${time}.`;
  } catch (err) {
    console.error(err);
    els.saveStatus.textContent = "Couldn't save the draft in this browser. Download your work to keep it.";
  }
}

let statusTimer = 0;
function flashStatus(text) {
  const previous = els.saveStatus.dataset.persist || els.saveStatus.textContent;
  els.saveStatus.dataset.persist = previous;
  els.saveStatus.textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    els.saveStatus.textContent = els.saveStatus.dataset.persist;
    delete els.saveStatus.dataset.persist;
  }, 3500);
}

function loadPage({ title = "", fileName = "", navOrder = "", navExclude = false, content = "" }) {
  els.title.value = title;
  els.fileName.value = fileName;
  els.navOrder.value = navOrder;
  els.navExclude.checked = !!navExclude;
  editor.commands.setContent(content, { emitUpdate: false });
  resizeTitle();
  updateFileNamePlaceholder();
  updateMarkdown();
  scheduleUiUpdate();
}

function isEmpty() {
  return editor.isEmpty && !els.title.value.trim();
}

$("#btn-new").addEventListener("click", async () => {
  if (!isEmpty() && !confirm("Start a new page? This clears the current draft. Download it first if you want to keep it.")) return;
  loadPage({});
  await drafts.clear().catch(() => {});
  els.saveStatus.textContent = "";
  els.title.focus();
});

$("#btn-open").addEventListener("click", () => els.openInput.click());

els.openInput.addEventListener("change", async () => {
  const file = els.openInput.files[0];
  els.openInput.value = "";
  if (!file) return;
  if (!isEmpty() && !confirm(`Open ${file.name}? This replaces the current draft.`)) return;
  try {
    const opened = await readOpenedFile(file);
    const page = parseMarkdown(opened.markdown, opened.images);
    loadPage({
      title: page.title,
      fileName: opened.fileName,
      navOrder: page.navOrder,
      navExclude: page.navExclude,
      content: page.html,
    });
    saveDraft();
  } catch (err) {
    console.error(err);
    alert(`Couldn't open ${file.name}. ${err.message || ""}`);
  }
});

(async function restoreDraft() {
  try {
    const draft = await drafts.load();
    if (draft) {
      loadPage({ ...draft, content: draft.doc });
      els.saveStatus.textContent = "Restored your draft from this browser.";
      return;
    }
  } catch (err) {
    console.error(err);
  }
  loadPage({});
})();
