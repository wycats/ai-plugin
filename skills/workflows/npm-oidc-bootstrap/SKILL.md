---
name: npm-oidc-bootstrap
description: >-
  Bootstrap a new npm package for GitHub Actions OIDC Trusted Publishing and
  release-plan automation. Use when publishing a scoped or unscoped npm package
  for the first time, setting up release-plan workflows, debugging OIDC
  publish failures, or migrating off long-lived npm tokens.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# npm OIDC Bootstrap

Bootstrapping a new npm package for OIDC Trusted Publishing has a specific
shape: npm requires a package to exist before a Trusted Publisher can be
registered, and a newly registered Trusted Publisher expires after 48 hours if
no OIDC publish succeeds through it. Treat bootstrap and the first real CI
publish as one continuous sequence so the package ships with SLSA provenance on
day zero and the trust relationship activates immediately.

Pair this workflow with
[Release Verification](../release-verification/SKILL.md "composition:reference")
for explicit release authorization and post-publish availability checks.

## Execution shape

```text
1. Prepare the repository (package.json, seed CHANGELOG.md, labels, workflows)
2. Run ephemeral placeholder bootstrap + register Trusted Publisher (--allow-publish)
3. Immediately merge the initial release PR (or push tag) so CI publishes via OIDC
4. Wait for live tarball HTTP 200 and SLSA provenance, then lock npm access to OIDC-only
```

## 1. Prepare the repository before touching npm

Confirm these invariants in the repository before running any publish command:

- **`package.json` metadata:** `repository.url` is set (`release-plan` throws
  without it), `publishConfig.access` is `"public"`, and for prerelease
  channels (`beta`/`alpha`), **both** `publishConfig.tag` and the explicit
  `release-plan` block are present (`release-plan@0.20.1` ignores
  `publishConfig.tag` and defaults to `latest` unless configured):

  ```json
  "publishConfig": { "access": "public", "tag": "beta" },
  "release-plan": {
    "semverIncrementAs": {
      "major": "prerelease",
      "minor": "prerelease",
      "patch": "prerelease"
    },
    "semverIncrementTag": "beta",
    "publishTag": "beta"
  }
  ```

- **Seed `CHANGELOG.md`:** `release-plan prepare` reads `./CHANGELOG.md`
  unconditionally and requires line 1 to match `/#.*Changelog.*$/i`. Commit a
  seed `# Changelog` before the first automated plan run.
- **GitHub labels:** Ensure `breaking`, `enhancement`, `bug`, `documentation`,
  `internal`, and `ignore` exist. Every PR merged after the baseline tag needs
  a label or `release-plan` exits `255`. For root-level single-package
  repositories (no `packages/*`), `github-changelog` maps every changed path
  (including `.github/` and tests) to the package, so apply `ignore` to
  purely non-releasable housekeeping PRs.
- **Workflows:**
  - Prefer calling shared SHA-pinned reusable workflows when the organization
    provides them (for `design-axioms/*`, use `design-axioms/.github`).
  - Never trigger `plan-release.yml` on `pull_request_target` (causes
    `startup_failure`). Trigger on `push: [main]`, `workflow_dispatch`, and
    `workflow_run: [Publish completed]`.
  - In `publish.yml`, declare `id-token: write`, `contents: write`, and
    `attestations: write` on both caller and callee. **Omit `registry-url`** on
    `actions/setup-node` (writing a placeholder `_authToken` in `.npmrc` breaks
    `pnpm publish` OIDC), use Node 24+ (CI OIDC publish needs `npm >= 11.5.1`;
    local `npm trust github` registration needs `npm >= 11.15.0`), set
    `NPM_CONFIG_PROVENANCE: true`, keep `persist-credentials: false`
    (`release-plan` creates tags via `octokit.git.createRef`, never `git push`),
    and serialize with `concurrency: { group: publish, cancel-in-progress: false }`.
  - If `pnpm build` writes to any tracked file, guard it in CI with
    `git diff --exit-code <file>` so `release-plan publish`'s clean-repo check
    never aborts after merge.

## 2. Bootstrap the placeholder and register the Trusted Publisher

Always isolate bootstrap credentials from `~/.npmrc` and target
`https://registry.npmjs.org/` explicitly so corporate Artifactory mirrors
(such as `registry.k8s.vercel.security`) cannot intercept `view`, `login`, or
`publish`. Use Proto's Node 24+ toolchain so `npm >= 11.15.0` is available for
`npm trust github` (`pnpm` has no `trust` subcommand).

Run the bundled pnpm-first script (`scripts/bootstrap-npm-oidc.sh`, or
`bootstrap-npm-oidc` if installed on `PATH`):

```bash
scripts/bootstrap-npm-oidc.sh <package-name> <owner/repo> --ensure-labels
```

The script creates a `0600` temporary `.npmrc` with `trap` logout cleanup,
publishes `0.0.0-bootstrap` under `--tag bootstrap` via `pnpm publish` (leaving
`beta` clean and avoiding a real version without provenance), and runs
`npm trust github <pkg> --repository <owner/repo> --file publish.yml --allow-publish -y`.

Verify from `npm trust list` that the repository, workflow filename
(`publish.yml`), and **`npm publish`** permission are all active (post-Sep-2026
trust configurations default to staged publish only unless `--allow-publish` is
explicitly enabled).

## 3. Trigger the real OIDC publish immediately

Do not let the 48-hour Trusted Publisher activation window sit idle. Open and
merge the initial release PR containing `CHANGELOG.md` and a seed
`.release-plan.json` targeting the first real version (for example
`0.1.0-beta.0` with `"tagName": "beta"`), or push the release tag for
tag-driven repositories. Confirm authorization with the user before merging or
tagging.

Watch `publish.yml` to completion. If a transient registry error interrupts
`release-plan publish` mid-way after creating the tag, re-run the failed job on
the same commit (`gh run rerun <id> --failed`); `release-plan` skips already
created tags, versions, and GitHub releases.

## 4. Verify live availability, provenance, and lock access

npm CDN indexing and tarball propagation routinely lag 2 to 8 minutes after
`publish` exits `0`. Poll until `dist.tarball` returns HTTP `200` and confirm
SLSA v1 provenance before sharing install commands or opening downstream
adoption PRs:

```bash
scripts/bootstrap-npm-oidc.sh --verify <version> <package-name>
```

Finally, in `https://www.npmjs.com/package/<package-name>/access`, set
**Publishing access** to **Require two-factor authentication and disallow
tokens** so future publishes remain OIDC-only.

## Reference: recurring failure modes

| Symptom | Cause | Resolution |
|---|---|---|
| `npm whoami` prints a mirror user or fresh version returns `404` | Local default registry points at a corporate mirror | Pass `--registry=https://registry.npmjs.org/` and run from a temp `--userconfig` `.npmrc` |
| `pnpm trust` prints p11-kit help | `pnpm` does not implement `trust`; falls through to `/usr/bin/trust` | Use Proto's `npm >= 11.15.0` (`npm trust github ... --allow-publish`) |
| `pnpm publish` ignores OIDC in GitHub Actions | `actions/setup-node` had `registry-url` set, writing `_authToken` into `.npmrc` | Remove `registry-url` from the publish job |
| `Prepare Release` PR stays `BLOCKED` / `action_required` | `peter-evans/create-pull-request` ran with `GITHUB_TOKEN`, which cannot trigger `pull_request` CI | Mint an org GitHub App installation token (`actions/create-github-app-token`); short-term workaround is closing and reopening the PR as a human (never bypass branch protection) |
| `plan-release.yml` never opens a PR after manual publish | `github-changelog` discovers baseline strictly via `git describe --abbrev=0 --tags --first-parent` | Ensure tag `v<pkg.version>` exists on `main` matching `package.json` |
| Reusable workflow OIDC rejected by npm | Caller or callee lacked `id-token: write`, or trust config named the reusable file instead of the caller | Register the **calling** workflow filename (`publish.yml`) on npm and declare `id-token: write` on both caller and callee |
