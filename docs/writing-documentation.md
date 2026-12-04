---
nav_order: 1
---

# Writing documentation

Every page on this site is a Markdown file in the `docs/` folder. Add a file, and it shows up in the sidebar.

## Add a page

1. Create a `.md` file somewhere under `docs/`. Use lowercase words separated by hyphens for the file name, e.g. `docs/accounts/mfa-setup.md`.
2. Start the file with a level-one heading. That heading becomes the page title and its name in the sidebar.

   ```markdown
   # Setting up multi-factor authentication

   Your content goes here.
   ```

3. Commit the file. The site rebuilds with the new page.

## Sections

Each folder inside `docs/` becomes a section in the sidebar. The folder name is used as the section title, so `docs/onboarding/` shows as **Onboarding**.

To give a section a different title, or a landing page of its own, add an `index.md` to the folder. Its heading becomes the section title, and the section title links to it.

## Ordering pages

Pages are sorted alphabetically by title. To put a page first, add `nav_order` at the very top of the file:

```markdown
---
nav_order: 1
---

# Page title
```

Lower numbers come first. Pages without `nav_order` follow, in alphabetical order. To hide a page from the sidebar, use `nav_exclude: true` instead.

## Images

Put images next to the page that uses them, in an `images` folder, and link them with a relative path:

```markdown
![The access request flow](images/access-request-flow.svg)
```

PNG, JPG, GIF, SVG and WebP all work. Images scale down to fit the page. See [New laptop setup](onboarding/new-laptop-setup.html) for an example.

## Callouts

Add `{: .note }`, `{: .tip }` or `{: .warning }` on the line straight after a quote to colour it:

```markdown
> Back up the device before you wipe it.
{: .warning }
```

> This is a note.
{: .note }

> This is a tip.
{: .tip }

> This is a warning.
{: .warning }

## Other formatting

Standard [GitHub-flavoured Markdown](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax) works, including tables, task lists and fenced code blocks with syntax highlighting.

| Shortcut | Action |
| --- | --- |
| <kbd>⌘</kbd> <kbd>Space</kbd> | Open Spotlight |
| <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>4</kbd> | Screenshot a selection |

## Linking to other pages

Link to another page by its path relative to the current file, with `.html` in place of `.md`:

```markdown
[Password resets](accounts/password-resets.html)
```
