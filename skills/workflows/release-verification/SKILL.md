---
name: release-verification
description: >-
  Use when preparing a release, taking an action that publishes it, or sharing
  install commands for a new version. Verify the package people will install
  and check that they can reach the authorized version.
metadata:
  wycats.kind: workflow
  wycats.user-invocable: "true"
  wycats.invocation: contextual
---

# Release Verification

## Confirm the scope

Identify the fixes that belong in this release and batch them into one
candidate. Check how the project publishes. A merge to the release branch or
a new tag may put the package in users’ hands. Explicit authorization covers
that one release. Without it, stop at release-ready and report what is ready
for the user to approve. A fix discovered after publication needs its own
release decision.

## Verify the artifact

Build the package the release process will distribute. Install that artifact
in a clean environment and exercise the behavior the fixes were meant to
restore. Add regression tests that would have caught those failures. For an
upgrade that changes stored state, start with a disposable copy from the
previous version and check that the upgraded installation can use the data.
Get explicit approval before exercising the upgrade against live state.

Run the relevant package and regression checks in CI on every supported OS.
For Windows, use a `windows-latest` runner to exercise the installed `.cmd`
launcher, paths containing spaces, and file locks during upgrade or replacement
where applicable. Name each OS you could not exercise and what remains
unverified. When the candidate goes through a PR,
[describe what the artifact checks established](../gh-write-pr-description/SKILL.md "composition:reference").

## Publish and verify availability

Immediately before the publishing action, recheck that the commit, package
version, destination, and passing checks match the candidate the user
authorized. If the candidate changed, verify the replacement and confirm its
scope before publishing.

After publishing, poll the install source in the background. For npm, wait for
`npm view <package>@<version> version` against the intended registry to return
the exact version. For a download, wait for `curl -sfIL <versioned-artifact-url>`
to succeed at the URL users will fetch. If propagation stalls, report what
the endpoint returns and investigate. Share the install command only once
the version it requests is available there.
