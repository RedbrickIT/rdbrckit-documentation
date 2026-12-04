// Export, import and draft storage.
import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { serializeDocument } from "./serialize.js";
import { normalisePath } from "./parse.js";

const MIME_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/avif": "avif",
};
const EXT_MIME = Object.fromEntries(Object.entries(MIME_EXT).map(([m, e]) => [e, m]));
EXT_MIME.jpeg = "image/jpeg";

export function slugify(text) {
  const slug = (text || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  return slug || "untitled";
}

function sanitiseFileBase(name) {
  return slugify(String(name || "").replace(/\.[a-z0-9]+$/i, "")) || "image";
}

/**
 * Builds the Markdown for a page, plus files for every image embedded in it.
 * Embedded images are written to images/<file-name>-<image-name>.<ext>.
 */
export function buildExport(page) {
  const slug = page.fileName;
  const files = new Map(); // data URL -> { path, bytes }
  const used = new Set();

  const resolveImage = (attrs) => {
    const src = attrs.src || "";
    if (!src.startsWith("data:")) return src;
    if (files.has(src)) return files.get(src).path;

    const { mime, bytes } = dataUrlToBytes(src);
    const ext = MIME_EXT[mime] || "png";
    let base = sanitiseFileBase(attrs.filename || attrs.alt || "image");
    if (!base.startsWith(`${slug}-`)) base = `${slug}-${base}`;
    let name = `${base}.${ext}`;
    for (let n = 2; used.has(name); n++) name = `${base}-${n}.${ext}`;
    used.add(name);

    const path = `images/${name}`;
    files.set(src, { path, bytes });
    return path;
  };

  const markdown = serializeDocument({ ...page, resolveImage });
  return { markdown, images: [...files.values()] };
}

export function hasEmbeddedImages(doc) {
  let found = false;
  const visit = (node) => {
    if (found) return;
    if (node.type === "image" && (node.attrs?.src || "").startsWith("data:")) found = true;
    (node.content || []).forEach(visit);
  };
  visit(doc);
  return found;
}

export function exportBlob(page) {
  const { markdown, images } = buildExport(page);
  if (!images.length) {
    return { blob: new Blob([markdown], { type: "text/markdown;charset=utf-8" }), name: `${page.fileName}.md` };
  }
  const entries = { [`${page.fileName}.md`]: strToU8(markdown) };
  for (const img of images) entries[img.path] = [img.bytes, { level: 0 }];
  const zipped = zipSync(entries, { level: 6 });
  return { blob: new Blob([zipped], { type: "application/zip" }), name: `${page.fileName}.zip` };
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Reads a .md file, or a .zip containing one .md file and its images.
 * @returns {Promise<{ markdown: string, fileName: string, images: Map<string, {src: string, filename: string}> }>}
 */
export async function readOpenedFile(file) {
  const images = new Map();
  const isZip = /\.zip$/i.test(file.name) || file.type === "application/zip";
  if (!isZip) {
    return { markdown: await file.text(), fileName: file.name.replace(/\.(md|markdown)$/i, ""), images };
  }

  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const paths = Object.keys(entries).filter((p) => !p.startsWith("__MACOSX/") && !p.endsWith("/"));
  const mdPaths = paths.filter((p) => /\.(md|markdown)$/i.test(p)).sort((a, b) => a.split("/").length - b.split("/").length);
  if (!mdPaths.length) throw new Error("The zip file doesn't contain a Markdown (.md) file.");

  const mdPath = mdPaths[0];
  const baseDir = mdPath.includes("/") ? mdPath.slice(0, mdPath.lastIndexOf("/") + 1) : "";

  for (const p of paths) {
    const ext = p.split(".").pop().toLowerCase();
    const mime = EXT_MIME[ext];
    if (!mime) continue;
    const rel = p.startsWith(baseDir) ? p.slice(baseDir.length) : p;
    images.set(normalisePath(rel), { src: bytesToDataUrl(entries[p], mime), filename: p.split("/").pop() });
  }

  const fileName = mdPath.split("/").pop().replace(/\.(md|markdown)$/i, "");
  return { markdown: strFromU8(entries[mdPath]), fileName, images };
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function dataUrlToBytes(url) {
  const [head, data] = url.split(",", 2);
  const mime = (head.match(/^data:([^;,]+)/) || [])[1] || "application/octet-stream";
  if (/;base64/.test(head)) {
    const bin = atob(data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime, bytes };
  }
  return { mime, bytes: strToU8(decodeURIComponent(data)) };
}

function bytesToDataUrl(bytes, mime) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return `data:${mime};base64,${btoa(bin)}`;
}

// Draft storage (IndexedDB, so drafts with large images fit) ------------------

const DB_NAME = "rdbrckit-docs-editor";
const STORE = "drafts";
const KEY = "current";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(req?.result);
    };
    tx.onerror = () => reject(tx.error);
  });
}

export const drafts = {
  load: () => withStore("readonly", (s) => s.get(KEY)),
  save: (draft) => withStore("readwrite", (s) => s.put(draft, KEY)),
  clear: () => withStore("readwrite", (s) => s.delete(KEY)),
};
