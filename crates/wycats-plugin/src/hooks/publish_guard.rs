use super::PolicyDecision;
use super::cli_args::{OptionSpec, has_bool_flag};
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

#[derive(Debug, Clone, Copy)]
enum ExemptionScope {
    /// Check flags across all arguments to the executable (e.g. `npm --dry-run publish`).
    WholeCommand,
    /// Check flags only after the matched subcommand (e.g. `cargo publish -n`, `gh release create --draft`).
    SubcommandArgs,
}

#[derive(Debug, Clone, Copy)]
struct Exemption {
    long: &'static str,
    short: Option<char>,
    scope: ExemptionScope,
    value_flags: &'static [&'static str],
}

const NPM_PUBLISH_VALUE_FLAGS: &[&str] = &[
    "--prefix",
    "-C",
    "--registry",
    "--userconfig",
    "--workspace",
    "-w",
    "--tag",
    "--access",
    "--otp",
    "--provenance-file",
    "--dir",
    "--filter",
    "-F",
    "--workspace-concurrency",
    "--publish-branch",
    "--cwd",
    "-c",
    "--config",
    "--token",
    "--directory",
    "--project",
    "--config-file",
    "--publish-url",
    "--index",
    "--username",
    "-u",
    "--password",
    "-p",
    "--repository",
    "-r",
];

const DRY_RUN_ANY: Option<Exemption> = Some(Exemption {
    long: "dry-run",
    short: None,
    scope: ExemptionScope::WholeCommand,
    value_flags: NPM_PUBLISH_VALUE_FLAGS,
});

const CARGO_DRY_RUN: Option<Exemption> = Some(Exemption {
    long: "dry-run",
    short: Some('n'),
    scope: ExemptionScope::SubcommandArgs,
    value_flags: &[
        "--token",
        "--index",
        "--registry",
        "-p",
        "--package",
        "--target",
        "--target-dir",
        "--manifest-path",
        "-F",
        "--features",
        "-j",
        "--jobs",
        "--color",
        "--config",
        "-C",
        "-Z",
    ],
});

const GH_DRAFT: Option<Exemption> = Some(Exemption {
    long: "draft",
    short: Some('d'),
    scope: ExemptionScope::SubcommandArgs,
    value_flags: &[
        "-t",
        "--title",
        "-n",
        "--notes",
        "-F",
        "--notes-file",
        "--notes-start-tag",
        "--target",
        "--discussion-category",
        "-R",
        "--repo",
    ],
});

#[derive(Debug, Clone, Copy)]
struct SubcommandRule {
    path: &'static [&'static str],
    label: &'static str,
    exemption: Option<Exemption>,
}

impl SubcommandRule {
    const fn new(
        path: &'static [&'static str],
        label: &'static str,
        exemption: Option<Exemption>,
    ) -> Self {
        Self {
            path,
            label,
            exemption,
        }
    }
}

#[derive(Debug, Clone, Copy)]
struct ToolRules {
    options: OptionSpec,
    /// Skip a leading `+toolchain` selector (e.g. `cargo +nightly publish`).
    skip_plus_prefix: bool,
    rules: &'static [SubcommandRule],
}

impl ToolRules {
    const fn new(options: OptionSpec, rules: &'static [SubcommandRule]) -> Self {
        Self {
            options,
            skip_plus_prefix: false,
            rules,
        }
    }

    const fn skip_plus_prefix(mut self) -> Self {
        self.skip_plus_prefix = true;
        self
    }

    fn match_args(&self, args: &[String]) -> Option<&'static str> {
        let args = if self.skip_plus_prefix
            && args.first().is_some_and(|arg| arg.starts_with('+'))
        {
            &args[1..]
        } else {
            args
        };

        for rule in self.rules {
            let Some(subcommand_args) = self.match_path(args, rule.path) else {
                continue;
            };
            if let Some(exemption) = rule.exemption {
                let flag_args = match exemption.scope {
                    ExemptionScope::WholeCommand => args,
                    ExemptionScope::SubcommandArgs => subcommand_args,
                };
                if has_bool_flag(
                    flag_args,
                    exemption.long,
                    exemption.short,
                    exemption.value_flags,
                ) {
                    return None;
                }
            }
            return Some(rule.label);
        }
        None
    }

    fn match_path<'a>(&self, mut args: &'a [String], path: &[&str]) -> Option<&'a [String]> {
        for &expected in path {
            let (found, rest) = self.options.split_first_positional(args)?;
            if found != expected {
                return None;
            }
            args = rest;
        }
        Some(args)
    }
}

const PYTHON_OPTS: OptionSpec = OptionSpec::with_value_flags(&["-W", "-X", "-m"]);

const TWINE_RULES: ToolRules = ToolRules::new(
    OptionSpec::ANY_BOOL,
    &[SubcommandRule::new(&["upload"], "twine upload", None)],
);

const TOOL_RULES: &[(&str, ToolRules)] = &[
    (
        "npm",
        ToolRules::new(
            OptionSpec::with_value_flags(&[
                "--prefix",
                "-C",
                "--registry",
                "--userconfig",
                "--workspace",
                "-w",
            ]),
            &[
                SubcommandRule::new(&["publish"], "npm publish", DRY_RUN_ANY),
                SubcommandRule::new(&["unpublish"], "npm unpublish", DRY_RUN_ANY),
                SubcommandRule::new(&["deprecate"], "npm deprecate", None),
                SubcommandRule::new(&["dist-tag", "add"], "npm dist-tag add", None),
                SubcommandRule::new(&["dist-tags", "add"], "npm dist-tag add", None),
            ],
        ),
    ),
    (
        "pnpm",
        ToolRules::new(
            OptionSpec::with_value_flags(&[
                "--dir",
                "-C",
                "--filter",
                "-F",
                "--workspace-concurrency",
                "--registry",
                "--tag",
            ]),
            &[SubcommandRule::new(&["publish"], "pnpm publish", DRY_RUN_ANY)],
        ),
    ),
    (
        "yarn",
        ToolRules::new(
            OptionSpec::with_value_flags(&["--cwd"]),
            &[
                SubcommandRule::new(&["publish"], "yarn publish", DRY_RUN_ANY),
                SubcommandRule::new(&["npm", "publish"], "yarn npm publish", DRY_RUN_ANY),
            ],
        ),
    ),
    (
        "bun",
        ToolRules::new(
            OptionSpec::with_value_flags(&["--cwd", "-c", "--config"]),
            &[SubcommandRule::new(&["publish"], "bun publish", DRY_RUN_ANY)],
        ),
    ),
    (
        "jsr",
        ToolRules::new(
            OptionSpec::ANY_BOOL,
            &[SubcommandRule::new(&["publish"], "jsr publish", DRY_RUN_ANY)],
        ),
    ),
    (
        "cargo",
        ToolRules::new(
            OptionSpec::with_value_flags(&["-C", "--config", "--color", "-Z"]),
            &[SubcommandRule::new(&["publish"], "cargo publish", CARGO_DRY_RUN)],
        )
        .skip_plus_prefix(),
    ),
    ("twine", TWINE_RULES),
    (
        "uv",
        ToolRules::new(
            OptionSpec::with_value_flags(&["--directory", "--project", "--config-file"]),
            &[SubcommandRule::new(&["publish"], "uv publish", DRY_RUN_ANY)],
        ),
    ),
    (
        "poetry",
        ToolRules::new(
            OptionSpec::with_value_flags(&["-C", "--directory"]),
            &[SubcommandRule::new(&["publish"], "poetry publish", DRY_RUN_ANY)],
        ),
    ),
    (
        "gem",
        ToolRules::new(
            OptionSpec::ANY_BOOL,
            &[SubcommandRule::new(&["push"], "gem push", None)],
        ),
    ),
    (
        "dotnet",
        ToolRules::new(
            OptionSpec::ANY_BOOL,
            &[SubcommandRule::new(&["nuget", "push"], "dotnet nuget push", None)],
        ),
    ),
    (
        "vsce",
        ToolRules::new(
            OptionSpec::ANY_BOOL,
            &[SubcommandRule::new(&["publish"], "vsce publish", None)],
        ),
    ),
    (
        "ovsx",
        ToolRules::new(
            OptionSpec::ANY_BOOL,
            &[SubcommandRule::new(&["publish"], "ovsx publish", None)],
        ),
    ),
    (
        "gh",
        ToolRules::new(
            OptionSpec::with_value_flags(&["-R", "--repo", "--hostname"]),
            &[
                SubcommandRule::new(&["release", "create"], "gh release create", GH_DRAFT),
                SubcommandRule::new(&["release", "new"], "gh release create", GH_DRAFT),
                SubcommandRule::new(&["release", "upload"], "gh release upload", None),
            ],
        ),
    ),
];

fn classify_invocation(argv: &[String]) -> Option<&'static str> {
    let (first, args) = argv.split_first()?;
    let exe = normalize_executable(first);

    if matches!(exe.as_str(), "python" | "python3" | "py") {
        return classify_python_module(args);
    }

    TOOL_RULES
        .iter()
        .find(|(name, _)| *name == exe.as_str())
        .and_then(|(_, rules)| rules.match_args(args))
}

/// Match `python -m twine upload` after skipping interpreter flags before `-m`.
fn classify_python_module(args: &[String]) -> Option<&'static str> {
    let mut scanner = PYTHON_OPTS.scan(args);
    while let Some(opt) = scanner.next_option() {
        if let Some(module) = opt.match_value(&["-m"]) {
            if module == Some("twine") {
                return TWINE_RULES.match_args(scanner.remaining());
            }
            return None;
        }
    }
    None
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
            "cargo publish -Fproduction",
            "cargo publish -Fjson",
            "cargo publish -pplugin",
            "twine upload dist/*",
            "python3 -m twine upload dist/*",
            "python3 -mtwine upload dist/*",
            "uv publish",
            "poetry publish",
            "gem push foo-1.0.0.gem",
            "dotnet nuget push bin/Release/Pkg.1.0.0.nupkg",
            "vsce publish",
            "ovsx publish",
            "npx -y @vscode/vsce@latest publish",
            "npx -c'npm publish'",
            "gh release create v1.0.0 --generate-notes",
            "gh release new v1.0.0 --generate-notes",
            "gh release create v1.0.0 -tprod",
            "gh release create v1.0.0 --title '--draft' --notes notes",
            "gh -R owner/repo release create v1.0.0 --draft=false",
            "gh release upload v1.0.0 dist/app.tar.gz",
            "case x in \"$(npm publish)\") :;; esac",
            // Compound / wrapped / subshell / nested forms:
            "pnpm test && npm publish",
            "pnpm publish --dry-run && npm publish",
            "NPM_TOKEN=secret npm publish",
            "sudo -E env NODE_ENV=prod cargo publish",
            "sudo -Eu root npm publish",
            "env -S'npm publish'",
            "env -S 'npm' publish",
            "env -iS 'npm publish'",
            "cat > \"$(npm publish)\"",
            "{ echo ok; } > \"$(cargo publish)\"",
            "cat <<EOF\n$(pnpm publish)\nEOF\n",
            "echo \"${TOKEN:-$(npm publish)}\"",
            "echo \"$(( $(cargo publish) ))\"",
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
            "gh release new v1.0.0 --draft",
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
            "cat <<'EOF'\nnpm publish\n$(cargo publish)\nEOF\n",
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
