// The editor's schema: only formatting the docs site can render.
import { Mark, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Blockquote from "@tiptap/extension-blockquote";
import Image from "@tiptap/extension-image";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";

export const CALLOUTS = ["note", "tip", "warning"];

// <kbd> keyboard keys, written to Markdown as inline HTML.
const Kbd = Mark.create({
  name: "kbd",
  excludes: "_",
  code: true,

  parseHTML() {
    return [{ tag: "kbd" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["kbd", mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      toggleKbd: () => ({ commands }) => commands.toggleMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return { "Mod-Shift-k": () => this.editor.commands.toggleKbd() };
  },
});

// Blockquotes with an optional callout style, written as {: .note } etc.
const CalloutBlockquote = Blockquote.extend({
  addAttributes() {
    return {
      callout: {
        default: null,
        parseHTML: (el) => CALLOUTS.find((c) => el.classList.contains(c)) || null,
        renderHTML: (attrs) => (attrs.callout ? { class: attrs.callout } : {}),
      },
    };
  },
});

// Images keep their original file name so exports can use it.
const DocImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      filename: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-filename"),
        renderHTML: (attrs) => (attrs.filename ? { "data-filename": attrs.filename } : {}),
      },
    };
  },
});

export function buildExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3, 4] },
      blockquote: false,
      underline: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: "https",
        HTMLAttributes: { rel: null, target: null },
      },
    }),
    CalloutBlockquote,
    Kbd,
    DocImage.configure({ inline: false, allowBase64: true }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: false } }),
    Placeholder.configure({ placeholder: "Start writing…" }),
  ];
}
