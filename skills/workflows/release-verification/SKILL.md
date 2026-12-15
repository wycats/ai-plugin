---
name: release-verification
description: >-
  Use when preparing or publishing a release, or before sharing an install
  command for a new version. Verify the packaged artifact, the scope of the
  user's authorization, and availability through the user's install channel.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# Release verification

## Confirm the scope

Identify the version, the fixes that belong together, and the action that
publishes them. Batch the agreed fixes into one candidate. An explicit
release request authorizes that release alone. A follow-up version needs its
own authorization, even when it fixes a defect in the release just shipped.
Without authorization, carry verification through to a release-ready handoff
and stop before the publishing action, including a merge or tag that triggers it.

## Verify the artifact

Build the package that users will receive. Install it in a clean environment
and exercise the changed behavior through the installed entry point. For a
stateful upgrade, start from a previous release with representative data,
upgrade a disposable copy, and check that the data survives and remains usable.
Obtain explicit approval before exercising an upgrade against live state.

Add or run regression tests that reproduce the failures behind the fixes.
Check the candidate in CI on every supported OS. For Windows, use
`windows-latest` and exercise the relevant installed `.cmd` entry points,
paths with spaces, and file-lock behavior during replacement or cleanup.
Record which checks ran against which artifact and disclose any OS that
remains unexercised. When the handoff is a PR,
[give reviewers the verification results and their limits](../gh-write-pr-description/SKILL.md "composition:reference").

## Publish and verify availability

Immediately before the publishing action, recheck that the commit, version,
artifact, and destination match the authorized release and the passing checks.
If the candidate changed, repeat the affected checks. If its scope changed,
confirm authorization for that scope before proceeding.

After publishing, poll the install channel in the background at a measured
interval. For npm, check that `npm view <package>@<version> version` returns
the exact version from the intended registry. For a download, check that
`curl -sfIL <versioned-artifact-url>` succeeds at the URL the installer uses.
Share the install command only after its availability check succeeds. If
polling reveals a publication failure, report the failure and hold the command.
