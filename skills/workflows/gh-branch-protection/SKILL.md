---
name: gh-branch-protection
description: >-
  Apply and audit the canonical GitHub default-branch repository ruleset across
  repositories. Use when creating a GitHub repository, setting up CI or branch
  protection, auditing unprotected default branches, or checking public-OSS
  readiness before making a private repository public.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# GH Branch Protection

Protect every default branch with one active GitHub repository ruleset so
changes land through pull requests, signed commits, resolved review threads,
and passing checks without ad-hoc drift across repositories.

## Canonical ruleset baseline

Apply this ruleset to `~DEFAULT_BRANCH` (`target: "branch"`,
`enforcement: "active"`, `bypass_actors: []`):

```json
{
  "name": "main",
  "target": "branch",
  "enforcement": "active",
  "conditions": {
    "ref_name": {
      "include": ["~DEFAULT_BRANCH"],
      "exclude": []
    }
  },
  "bypass_actors": [],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_signatures" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": false,
        "required_reviewers": [],
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": true,
        "require_extra_approval_for_unattributed_changes": true,
        "allowed_merge_methods": ["squash", "rebase"]
      }
    },
    {
      "type": "code_quality",
      "parameters": {
        "severity": "all"
      }
    },
    {
      "type": "copilot_code_review",
      "parameters": {
        "review_on_push": true,
        "review_draft_pull_requests": true
      }
    }
  ]
}
```

### Applying via `gh api`

Create a new ruleset on a repository with no default-branch ruleset:

```bash
gh api --method POST repos/<owner>/<repo>/rulesets --input ruleset.json
```

Update an existing ruleset in place by ID (preserving its ruleset ID and any
explicit per-repository exceptions listed below):

```bash
gh api --method PUT repos/<owner>/<repo>/rulesets/<ruleset-id> --input ruleset.json
```

Remove superseded legacy branch protection once the active ruleset covers all
requirements so each repository has one authoritative protection surface:

```bash
gh api --method DELETE repos/<owner>/<repo>/branches/<default-branch>/protection
```

## Allowed per-repository adaptations

Keep every deviation explicit and minimal:

- **Required status checks (`required_status_checks`):** Add unconditional CI
  job contexts (`integration_id: 15368` for GitHub Actions,
  `strict_required_status_checks_policy: true`). Only require jobs that run on
  every PR; wrap path-filtered matrices in a single always-run aggregator job
  before requiring them.
- **Automated release/build bot bypass (`bypass_actors`):** Grant `DeployKey`
  (`actor_id: null`, `bypass_mode: "always"`) only when an automated release
  or build workflow must push generated artifacts directly to `main`. Keep user
  and admin bypasses empty.
- **Feature availability by repository tier:** If the GitHub API rejects
  `code_quality` or `copilot_code_review` because the owning account or
  organization does not have that feature enabled, omit only the unsupported
  rule and keep `deletion`, `non_fast_forward`, `required_signatures`, and the
  full `pull_request` parameters intact.

## Private repositories on Free-plan organizations

GitHub enforces repository rulesets and branch protection on public
repositories and on private repositories under personal GitHub Pro or paid
organization plans. Private repositories inside a Free-plan organization cannot
activate rulesets until the organization upgrades or the repository becomes
public.

Before flipping any private repository to public, audit **both `HEAD` and the
complete Git history**:

1. **License:** Verify a root `LICENSE` (or dual `LICENSE-MIT`/`LICENSE-APACHE`)
   and matching package metadata (`Cargo.toml`, `package.json`).
2. **Donor code and history:** Confirm no `LICENSE.private` or proprietary
   donor files remain in `HEAD` or in older commits.
3. **Secrets and workstation paths:** Scan tracked files and commit history for
   tokens, private keys, internal org/repo links, internal model or service
   codenames, and hardcoded local home paths (`/Users/<name>` or
   `C:\Users\<name>`).
4. **Build and CI portability:** Confirm dependencies and workflows do not rely
   on private local sibling links or machine-specific paths.

## Verify live enforcement

After creating or updating a ruleset, inspect the live GitHub projection rather
than assuming the request matched:

```bash
gh api repos/<owner>/<repo>/rulesets?includes_parents=true --jq '.[] | {id, name, enforcement}'
gh api repos/<owner>/<repo>/rules/branches/<default-branch> --jq 'map(.type)'
```

Confirm `enforcement` is `"active"`, `bypass_actors` contains no unexpected
actors, and legacy `branches/<default-branch>/protection` returns `404` when
superseded.
