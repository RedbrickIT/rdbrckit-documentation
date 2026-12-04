# Redbrick IT Documentation

Processes and guides from the Redbrick IT team, published as a [Jekyll](https://jekyllrb.com) site. All content is plain Markdown in the `docs/` folder.

## Adding a page

1. Create a `.md` file anywhere under `docs/`, e.g. `docs/accounts/mfa-setup.md`.
2. Start it with a `# Heading`. That heading is the page title and its name in the sidebar.
3. Commit it. No front matter or config changes are needed.

Each folder inside `docs/` becomes a sidebar section, named after the folder. The full guide, covering images, ordering and callouts, is on the site itself at [docs/writing-documentation.md](docs/writing-documentation.md).

### Images

Put images in an `images/` folder next to the page and use a relative path:

```markdown
![Description of the image](images/screenshot.png)
```

## Running the site locally

### One-time setup (macOS)

The site needs Ruby 3.4, installed through [Homebrew](https://brew.sh):

```bash
brew install ruby@3.4
```

Homebrew's Ruby has to come before the macOS system Ruby on your `PATH`. Add this line to `~/.zprofile`, then open a new terminal:

```bash
export PATH="/opt/homebrew/opt/ruby@3.4/bin:/opt/homebrew/lib/ruby/gems/3.4.0/bin:$PATH"
```

Check that `ruby -v` reports 3.4. Then install the site's gems into `vendor/bundle` from the project folder:

```bash
bundle config set --local path vendor/bundle
bundle install
```

### Start the dev server

```bash
bundle exec jekyll serve --livereload
```

Open <http://localhost:4000>. Pages rebuild and the browser refreshes when you save a file. Changes to `_config.yml` need a server restart.

To build the static site without serving it, run `bundle exec jekyll build`. The output goes to `_site/`.

## Project layout

| Path | What it is |
| --- | --- |
| `docs/` | All documentation pages (Markdown) and their images |
| `index.md` | The home page |
| `_config.yml` | Site settings: title, description, `baseurl`, GitHub repository |
| `_layouts/doc.html` | The page template: top bar, sidebar and content area |
| `_includes/nav.html` | Builds the sidebar from the files in `docs/` |
| `_includes/wordmark.svg` | The Redbrick wordmark. It uses `currentColor` so it matches the theme |
| `assets/css/site.css` | All styles. Colours for both themes are CSS variables at the top |
| `assets/js/site.js` | Theme toggle, mobile menu and heading links |
| `editor/` | The visual editor page and its built script (`editor.js`, generated, don't edit by hand) |
| `editor-src/` | Source for the editor. Not published |

## Visual editor

A WYSIWYG editor for writing pages lives at `/editor/` on the site (e.g. <http://localhost:4000/editor/>). Nothing on the site links to it, and it's marked `noindex`, so people only find it if they're given the URL.

The editor is desktop-only. In windows narrower than 768px (phones, or a very narrow desktop window) the page shows a message saying so instead, and the editor's script isn't downloaded. Widening the window loads the editor without a reload. The 768px width is set in two places that must match: the `@media` rule for `.editor-unsupported` in `editor/editor.css`, and the script loader at the bottom of `editor/index.html`.

It supports every format the site renders: headings, bold, italic, strikethrough, inline code, keyboard keys, links, bulleted/numbered/check lists, quotes, note/tip/warning callouts, code blocks with a language, tables, images and dividers. The panel on the right sets the file name, `nav_order` and `nav_exclude`, and the Markdown tab shows the exact output.

- **Download** gives a `.md` file. If the page has uploaded or pasted images, it gives a `.zip` containing the `.md` file and an `images/` folder instead; unzip it into the folder under `docs/` where the page belongs.
- **Open…** loads an existing `.md` file, or a `.zip` exported earlier, to keep editing it.
- Drafts are saved automatically in the browser (IndexedDB), so a refresh doesn't lose work. They aren't shared between browsers or people.

The editor can't save to the site itself. Exported files still need to be committed to `docs/`.

### Changing the editor

The editor is built with [TipTap](https://tiptap.dev) and bundled with esbuild. This needs [Node.js](https://nodejs.org) (`brew install node`), but only when you change the editor's code; building the site doesn't need it.

```bash
cd editor-src
npm install
npm run build
```

`npm run build` writes `editor/editor.js`; commit it along with your source changes. `npm run watch` rebuilds on every save while you work.

| File | What it does |
| --- | --- |
| `src/extensions.js` | Which formats the editor allows, including callouts and keyboard keys |
| `src/serialize.js` | Converts the editor's content to kramdown-compatible Markdown |
| `src/parse.js` | Converts an opened Markdown file back into editor content |
| `src/files.js` | `.md`/`.zip` export and import, and draft storage |
| `src/main.js` | Toolbar, dialogs, side panel and autosave |

If you add a new formatting feature to the site, add it to `extensions.js`, `serialize.js` and `parse.js` so the editor can produce it.

## Hosting

`jekyll build` produces a plain static site in `_site/` that any static host can serve. If the site will be served from a sub-path (for example a GitHub Pages project site at `/rdbrckit-documentation/`), set `baseurl` in `_config.yml` to that path.
