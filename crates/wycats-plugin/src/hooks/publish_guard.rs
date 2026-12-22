use super::PolicyDecision;
use super::shell::{extract_invocations, normalize_executable};

/// Check a terminal command string for direct package or release publication
/// operations. Returns `Some(PolicyDecision::ForceAsk(_))` when a recognizable
/// direct publish command is present, and `None` (abstain) otherwise.
pub fn check_command(command: &str) -> Option<PolicyDecision> {
    for argv in extract_invocations(command) {
        if let Some(op) = classify_invocation(&argv) {
            return Some(PolicyDecision::ForceAsk(format!(
                "This command performs a direct release publication ({op}). Confirm that the package, version, and destination match the release you authorized."
            )));
        }
    }
    None
}

fn classify_invocation(argv: &[String]) -> Option<&'static str> {
    if argv.is_empty() {
        return None;
    }

    let exe = normalize_executable(&argv[0]);
    let args = &argv[1..];

    match exe.as_str() {
        "npm" => classify_npm(args),
        "pnpm" => classify_pnpm(args),
        "yarn" => classify_yarn(args),
        "bun" => classify_bun(args),
        "jsr" => classify_simple_publish("jsr", args, &[]),
        "cargo" => classify_cargo(args),
        "twine" => classify_twine(args),
        "python" | "python3" | "py" => classify_python_module(args),
        "uv" => classify_simple_publish("uv", args, &["--directory", "--project", "--config-file"]),
        "poetry" => classify_simple_publish("poetry", args, &["-C", "--directory"]),
        "gem" => classify_gem(args),
        "dotnet" => classify_dotnet(args),
        "vsce" => classify_vsce_or_ovsx("vsce", args),
        "ovsx" => classify_vsce_or_ovsx("ovsx", args),
        "gh" => classify_gh(args),
        _ => None,
    }
}

/// Find the first positional subcommand token and the slice of arguments that
/// follow it, skipping tool-specific global flags (both boolean and value-taking).
fn first_subcommand<'a>(
    args: &'a [String],
    value_flags: &[&str],
) -> Option<(&'a str, &'a [String])> {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            return args.get(i + 1).map(|s| (s.as_str(), &args[i + 2..]));
        }
        if value_flags.contains(&arg) {
            i += 2;
            continue;
        }
        if arg.starts_with('-') {
            i += 1;
            continue;
        }
        return Some((arg, &args[i + 1..]));
    }
    None
}

/// Returns true iff `--dry-run` (or an optional short alias such as `-n`) is
/// enabled for this specific simple command, without being negated by
/// `--dry-run=false`.
fn has_dry_run(args: &[String], short_flag: Option<char>) -> bool {
    let mut enabled = false;
    for arg in args {
        if arg == "--" {
            break;
        }
        if arg == "--dry-run" || arg == "--dry-run=true" {
            enabled = true;
        } else if arg == "--dry-run=false" || arg == "--no-dry-run" {
            enabled = false;
        } else if let Some(short) = short_flag
            && arg.starts_with('-')
            && !arg.starts_with("--")
            && arg[1..].contains(short)
        {
            enabled = true;
        }
    }
    enabled
}

fn has_draft_flag(args: &[String]) -> bool {
    let mut enabled = false;
    for arg in args {
        if arg == "--" {
            break;
        }
        if arg == "--draft" || arg == "--draft=true" || arg == "-d" {
            enabled = true;
        } else if arg == "--draft=false" {
            enabled = false;
        }
    }
    enabled
}

fn classify_npm(args: &[String]) -> Option<&'static str> {
    let value_flags = ["--prefix", "-C", "--registry", "--userconfig", "--workspace", "-w"];
    let (sub, rest) = first_subcommand(args, &value_flags)?;
    match sub {
        "publish" => (!has_dry_run(args, None)).then_some("npm publish"),
        "unpublish" => (!has_dry_run(args, None)).then_some("npm unpublish"),
        "deprecate" => Some("npm deprecate"),
        "dist-tag" | "dist-tags" => {
            let (action, _) = first_subcommand(rest, &value_flags)?;
            (action == "add").then_some("npm dist-tag add")
        }
        _ => None,
    }
}

fn classify_pnpm(args: &[String]) -> Option<&'static str> {
    let value_flags = [
        "--dir",
        "-C",
        "--filter",
        "-F",
        "--workspace-concurrency",
        "--registry",
        "--tag",
    ];
    let (sub, _) = first_subcommand(args, &value_flags)?;
    if sub == "publish" && !has_dry_run(args, None) {
        Some("pnpm publish")
    } else {
        None
    }
}

fn classify_yarn(args: &[String]) -> Option<&'static str> {
    let value_flags = ["--cwd"];
    let (sub, rest) = first_subcommand(args, &value_flags)?;
    match sub {
        "publish" => (!has_dry_run(args, None)).then_some("yarn publish"),
        "npm" => {
            let (action, _) = first_subcommand(rest, &value_flags)?;
            (action == "publish" && !has_dry_run(args, None)).then_some("yarn npm publish")
        }
        _ => None,
    }
}

fn classify_bun(args: &[String]) -> Option<&'static str> {
    let value_flags = ["--cwd", "-c", "--config"];
    let (sub, _) = first_subcommand(args, &value_flags)?;
    (sub == "publish" && !has_dry_run(args, None)).then_some("bun publish")
}

fn classify_simple_publish(
    tool: &'static str,
    args: &[String],
    value_flags: &[&str],
) -> Option<&'static str> {
    let (sub, _) = first_subcommand(args, value_flags)?;
    if sub != "publish" || has_dry_run(args, None) {
        return None;
    }
    match tool {
        "jsr" => Some("jsr publish"),
        "uv" => Some("uv publish"),
        "poetry" => Some("poetry publish"),
        _ => None,
    }
}

fn classify_cargo(args: &[String]) -> Option<&'static str> {
    // Skip leading `+toolchain` (e.g., `cargo +nightly publish`).
    let mut i = 0;
    if args.first().is_some_and(|a| a.starts_with('+')) {
        i = 1;
    }
    let value_flags = ["-C", "--config", "--color", "-Z"];
    let (sub, rest) = first_subcommand(&args[i..], &value_flags)?;
    if sub == "publish" && !has_dry_run(rest, Some('n')) {
        Some("cargo publish")
    } else {
        None
    }
}

fn classify_twine(args: &[String]) -> Option<&'static str> {
    let (sub, _) = first_subcommand(args, &[])?;
    (sub == "upload").then_some("twine upload")
}

fn classify_python_module(args: &[String]) -> Option<&'static str> {
    // Match `python -m twine upload` (skipping interpreter flags before `-m`).
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "-m" {
            let module = args.get(i + 1).map(String::as_str)?;
            if module == "twine" {
                let (sub, _) = first_subcommand(&args[i + 2..], &[])?;
                return (sub == "upload").then_some("twine upload");
            }
            return None;
        }
        if matches!(arg, "-W" | "-X") {
            i += 2;
            continue;
        }
        if arg.starts_with('-') {
            i += 1;
            continue;
        }
        break;
    }
    None
}

fn classify_gem(args: &[String]) -> Option<&'static str> {
    let (sub, _) = first_subcommand(args, &[])?;
    (sub == "push").then_some("gem push")
}

fn classify_dotnet(args: &[String]) -> Option<&'static str> {
    let (sub, rest) = first_subcommand(args, &[])?;
    if sub != "nuget" {
        return None;
    }
    let (action, _) = first_subcommand(rest, &[])?;
    (action == "push").then_some("dotnet nuget push")
}

fn classify_vsce_or_ovsx(tool: &'static str, args: &[String]) -> Option<&'static str> {
    let (sub, _) = first_subcommand(args, &[])?;
    if sub != "publish" {
        return None;
    }
    match tool {
        "vsce" => Some("vsce publish"),
        "ovsx" => Some("ovsx publish"),
        _ => None,
    }
}

fn classify_gh(args: &[String]) -> Option<&'static str> {
    let value_flags = ["-R", "--repo", "--hostname"];
    let (sub, rest) = first_subcommand(args, &value_flags)?;
    if sub != "release" {
        return None;
    }
    let (action, action_args) = first_subcommand(rest, &value_flags)?;
    match action {
        "create" => (!has_draft_flag(action_args)).then_some("gh release create"),
        "upload" => Some("gh release upload"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guards_direct_publication_commands() {
        let guarded = [
            "npm publish",
            "npm publish --access public",
            "npm --prefix packages/foo publish",
            "npm publish --dry-run=false",
            "npm unpublish my-pkg@1.0.0",
            "npm deprecate my-pkg@1.0.0 'use v2'",
            "npm dist-tag add my-pkg@1.0.0 latest",
            "pnpm publish",
            "pnpm --filter @org/pkg -r publish --no-git-checks",
            "yarn publish",
            "yarn npm publish --access public",
            "bun publish",
            "jsr publish",
            "cargo publish",
            "cargo +nightly publish --locked",
            "cargo publish --dry-run=false",
            "twine upload dist/*",
            "python3 -m twine upload dist/*",
            "uv publish",
            "poetry publish",
            "gem push foo-1.0.0.gem",
            "dotnet nuget push bin/Release/Pkg.1.0.0.nupkg",
            "vsce publish",
            "ovsx publish",
            "npx -y @vscode/vsce@latest publish",
            "gh release create v1.0.0 --generate-notes",
            "gh -R owner/repo release create v1.0.0 --draft=false",
            "gh release upload v1.0.0 dist/app.tar.gz",
            // Compound / wrapped / subshell / nested forms:
            "pnpm test && npm publish",
            "pnpm publish --dry-run && npm publish",
            "NPM_TOKEN=secret npm publish",
            "sudo -E env NODE_ENV=prod cargo publish",
            "sh -c 'pnpm publish'",
            "echo $(npm publish)",
            "if true; then cargo publish; fi",
            "\"C:\\Program Files\\nodejs\\npm.cmd\" publish",
            "C:\\nodejs\\npm.cmd publish",
        ];

        for cmd in guarded {
            assert!(
                matches!(check_command(cmd), Some(PolicyDecision::ForceAsk(_))),
                "expected ForceAsk for: {cmd}"
            );
        }
    }

    #[test]
    fn abstains_on_safe_dry_run_inspection_and_indirect_commands() {
        let allowed = [
            "npm publish --dry-run",
            "pnpm publish --dry-run",
            "yarn npm publish --dry-run",
            "bun publish --dry-run",
            "jsr publish --dry-run",
            "cargo publish --dry-run",
            "cargo publish -n",
            "uv publish --dry-run",
            "poetry publish --dry-run",
            "gh release create v1.0.0 --draft",
            "gh release create v1.0.0 -d",
            "npm view @wycats/pkg version",
            "npm info @wycats/pkg",
            "npm pack",
            "npm whoami",
            "pnpm pack",
            "cargo package",
            "gh release view v1.0.0",
            "gh release list",
            "gh pr merge 108 --squash",
            "git tag v1.0.0",
            "git push origin main",
            "git push --tags",
            "git push --follow-tags",
            "git commit -m \"docs: document npm publish\"",
            "rg 'cargo publish' docs/",
            "echo 'npm publish'",
            "# npm publish",
            "cat <<'EOF'\nnpm publish\ncargo publish\nEOF\n",
            "command -v npm",
            "git add src/App.tsx",
        ];

        for cmd in allowed {
            assert_eq!(
                check_command(cmd),
                None,
                "expected abstain (None) for: {cmd}"
            );
        }
    }
}
