---
name: gh-attach-media
description: >-
  Attach local screenshots, images, or videos to GitHub pull requests, issues,
  comments, or issue artifacts using `gh ... --attach`. Use whenever adding
  visual evidence or screenshots to a GitHub PR, issue, or comment so assets are
  hosted permanently under `github.com/user-attachments/assets/...` without
  creating gists or committing binaries to git.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# GH Attach Media

Upload local screenshots, images, and short videos directly to GitHub's
permanent `user-attachments` storage using GitHub CLI's built-in `--attach` flag
(`gh >= 2.99.0`; `--body-file`-relative path rewriting in `gh >= 2.103.0`).
Keeping review visuals in permanent GitHub attachments preserves them in PR and
issue history without polluting git branches or relying on fragile third-party
links.

## Supported commands

- `gh pr create --attach` / `gh pr edit --attach` / `gh pr comment --attach`
- `gh issue create --attach` / `gh issue edit --attach` / `gh issue comment --attach`
- `gh issue artifact create --attach` (`gh >= 2.103.0`)

## Inline placement procedure

Prefer writing the body to a file alongside the captures so `gh` rewrites each
local Markdown reference in place while preserving its position and alt text:

1. Write the PR or issue body to a Markdown file in the same directory as the
   captures (or reference them relative to the body file's directory):

   ```markdown
   ![Theme popover with light-DOM sliders](./theme-popover.png)
   ```

2. Pass `--body-file` together with one `--attach` flag per local file (up to 50
   files per invocation). `gh` uploads each file and replaces matching Markdown
   references with permanent `user-attachments` URLs:

   ```bash
   gh pr edit <number> --repo <owner>/<repo> \
     --body-file ./pr-body.md \
     --attach ./theme-popover.png \
     --attach ./reorder-focus.png
   ```

3. For quick appends without rewriting existing body text, omit `--body` and
   `--body-file` and pass the alt text after `#`:

   ```bash
   gh pr edit <number> --repo <owner>/<repo> \
     --attach './screenshot.png#Visible focus ring after reorder'
   ```

## Verify the published body

Before finishing, inspect the published PR or issue body directly to confirm
that every image or video resolved to a permanent `user-attachments` URL and no
local file paths or temporary hosts remain:

```bash
gh pr view <number> --repo <owner>/<repo> --json body --jq '.body' | grep -E '!\[|user-attachments'
```

## Why alternative hosting fails

- **Temporary GitHub Gists:** GitHub renders raw `gist.githubusercontent.com`
  URLs directly with a short cache rather than re-hosting them, so deleting the
  gist breaks every image in the PR.
- **GitHub Release download URLs (`.../releases/download/...`):** GitHub's
  Camo/CSP policies block release download links from rendering as inline
  Markdown images.
- **Private-repo `raw.githubusercontent.com` URLs or committed binaries:**
  Authenticated raw links fail to render reliably for reviewers, and committing
  review-only screenshots bloats repository history.
