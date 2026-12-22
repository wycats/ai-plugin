//! Declarative CLI option scanning shared by shell wrapper unwrapping and
//! command-policy classifiers.

/// Specification for skipping a command's leading options to reach its first
/// positional argument (a subcommand or wrapped executable).
#[derive(Debug, Clone, Copy)]
pub(super) struct OptionSpec {
    /// Options that consume the following token as their value (e.g. `"-u"`, `"--user"`).
    /// `--opt=val` forms are single tokens and are skipped automatically.
    value_flags: &'static [&'static str],
    /// Explicit boolean flags skipped when `skip_unknown_flags` is `false`.
    bool_flags: &'static [&'static str],
    /// When `true`, any unrecognized `-...` token is skipped as a boolean flag.
    skip_unknown_flags: bool,
    /// When `true`, leading `NAME=VALUE` tokens are skipped as environment assignments.
    skip_env_assignments: bool,
}

impl OptionSpec {
    /// Skip any `-...` token as a boolean flag, with no value-taking options.
    pub(super) const ANY_BOOL: Self = Self::with_value_flags(&[]);

    /// Skip the listed value-taking options (consuming 2 tokens each) and any
    /// other `-...` token as a boolean flag.
    pub(super) const fn with_value_flags(value_flags: &'static [&'static str]) -> Self {
        Self {
            value_flags,
            bool_flags: &[],
            skip_unknown_flags: true,
            skip_env_assignments: false,
        }
    }

    /// Skip only the explicitly listed boolean flags; stop at any other token.
    pub(super) const fn with_bool_flags(bool_flags: &'static [&'static str]) -> Self {
        Self {
            value_flags: &[],
            bool_flags,
            skip_unknown_flags: false,
            skip_env_assignments: false,
        }
    }

    /// Also skip leading `NAME=VALUE` environment assignments before the command.
    pub(super) const fn skip_env(mut self) -> Self {
        self.skip_env_assignments = true;
        self
    }

    /// Begin scanning leading options in `args`.
    pub(super) const fn scan(self, args: &[String]) -> OptionScanner<'_> {
        OptionScanner {
            spec: self,
            args,
            index: 0,
            done: false,
        }
    }

    /// Skip leading options and return the slice starting at the first positional argument.
    pub(super) fn skip_to_positional(self, args: &[String]) -> &[String] {
        let mut scanner = self.scan(args);
        while scanner.next_option().is_some() {}
        scanner.remaining()
    }

    /// Skip leading options and return `(first_positional, remaining_args)`.
    pub(super) fn split_first_positional(self, args: &[String]) -> Option<(&str, &[String])> {
        let (first, rest) = self.skip_to_positional(args).split_first()?;
        Some((first.as_str(), rest))
    }
}

/// Stateful cursor over a command's leading options up to `--` or the first positional argument.
pub(super) struct OptionScanner<'a> {
    spec: OptionSpec,
    args: &'a [String],
    index: usize,
    done: bool,
}

/// A single leading option consumed by [`OptionScanner`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum ScannedOption<'a> {
    /// A flag from `value_flags` paired with its following argument (if present).
    WithValue {
        flag: &'a str,
        value: Option<&'a str>,
    },
    /// A single-token option (boolean flag, `--opt=val`, or `NAME=VALUE` assignment).
    Single(&'a str),
}

impl<'a> ScannedOption<'a> {
    /// If this option matches one of `flags` (as `--flag <val>`, `-f <val>`, or
    /// `--flag=<val>`), return `Some(maybe_value)`.
    pub(super) fn match_value(self, flags: &[&str]) -> Option<Option<&'a str>> {
        match self {
            Self::WithValue { flag, value } if flags.contains(&flag) => Some(value),
            Self::Single(arg) => flags
                .iter()
                .copied()
                .filter(|f| f.starts_with("--"))
                .find_map(|f| arg.strip_prefix(f)?.strip_prefix('='))
                .map(Some),
            _ => None,
        }
    }
}

impl<'a> OptionScanner<'a> {
    /// Advance past and return the next leading option, or `None` once `--`,
    /// a positional argument, or the end of `args` is reached.
    pub(super) fn next_option(&mut self) -> Option<ScannedOption<'a>> {
        if self.done {
            return None;
        }
        let arg = self.args.get(self.index)?.as_str();
        if arg == "--" {
            self.index += 1;
            self.done = true;
            return None;
        }
        if self.spec.value_flags.contains(&arg) {
            let value = self.args.get(self.index + 1).map(String::as_str);
            self.index = (self.index + 2).min(self.args.len());
            return Some(ScannedOption::WithValue { flag: arg, value });
        }
        // Handle attached short-option values (`-S"npm publish"`, `-mtwine`) and
        // bundled short flags ending in a value flag (`-iS "npm publish"`, `-Eu root`).
        if arg.starts_with('-') && !arg.starts_with("--") && arg.len() > 2 {
            for (byte_idx, ch) in arg[1..].char_indices() {
                if !ch.is_ascii_alphabetic() {
                    break;
                }
                if let Some(flag) = self.spec.value_flags.iter().copied().find(|f| {
                    f.len() == 2 && f.starts_with('-') && f.as_bytes()[1] == ch as u8
                }) {
                    let rest = &arg[1 + byte_idx + ch.len_utf8()..];
                    if !rest.is_empty() {
                        self.index += 1;
                        return Some(ScannedOption::WithValue {
                            flag,
                            value: Some(rest),
                        });
                    }
                    let value = self.args.get(self.index + 1).map(String::as_str);
                    self.index = (self.index + 2).min(self.args.len());
                    return Some(ScannedOption::WithValue { flag, value });
                }
            }
        }
        if self.spec.bool_flags.contains(&arg)
            || (self.spec.skip_unknown_flags && arg.starts_with('-'))
            || (self.spec.skip_env_assignments && is_env_assignment(arg))
        {
            self.index += 1;
            return Some(ScannedOption::Single(arg));
        }
        self.done = true;
        None
    }

    /// Return the unconsumed suffix of `args` (starting after `--` if `--` was seen).
    pub(super) fn remaining(&self) -> &'a [String] {
        &self.args[self.index..]
    }
}

/// Returns `true` if `token` is a POSIX `NAME=VALUE` environment assignment.
pub(super) fn is_env_assignment(token: &str) -> bool {
    let Some((name, _)) = token.split_once('=') else {
        return false;
    };
    let mut chars = name.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    (first.is_ascii_alphabetic() || first == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// Returns `true` iff `--<name>` (or an optional exact short alias such as `'n'`
/// or `'d'`) is enabled in `args` before `--`, honoring later `--<name>=false`
/// and `--no-<name>` negations and skipping argument values of `value_flags`
/// (so e.g. `--title --draft` is not mistaken for `--draft`).
pub(super) fn has_bool_flag(
    args: &[String],
    name: &str,
    short: Option<char>,
    value_flags: &[&str],
) -> bool {
    let mut enabled = false;
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            break;
        }
        if consumes_next_arg(arg, value_flags) {
            i = (i + 2).min(args.len());
            continue;
        }
        if let Some(long) = arg.strip_prefix("--") {
            if long == name {
                enabled = true;
            } else if let Some(val) = long.strip_prefix(name).and_then(|s| s.strip_prefix('=')) {
                match val {
                    "true" => enabled = true,
                    "false" => enabled = false,
                    _ => {}
                }
            } else if long.strip_prefix("no-") == Some(name) {
                enabled = false;
            }
        } else if let Some(short) = short
            && arg.len() == 2
            && arg.starts_with('-')
            && arg.as_bytes()[1] == short as u8
        {
            enabled = true;
        }
        i += 1;
    }
    enabled
}

fn consumes_next_arg(arg: &str, value_flags: &[&str]) -> bool {
    if value_flags.contains(&arg) {
        return true;
    }
    // Bundled short flags ending in a value-taking short flag (e.g. `-pt <title>`).
    if let Some(cluster) = arg.strip_prefix('-')
        && !cluster.starts_with('-')
        && cluster.len() > 1
        && cluster.chars().all(|c| c.is_ascii_alphabetic())
        && let Some(last) = cluster.as_bytes().last().copied()
    {
        return value_flags
            .iter()
            .any(|f| f.len() == 2 && f.starts_with('-') && f.as_bytes()[1] == last);
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vec_s(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| (*s).to_string()).collect()
    }

    #[test]
    fn skips_value_flags_env_assignments_and_double_dash() {
        let spec = OptionSpec::with_value_flags(&["-u", "--user"]).skip_env();
        let args = vec_s(&["-E", "-u", "root", "FOO=1", "--", "-v", "npm"]);
        assert_eq!(
            spec.skip_to_positional(&args),
            vec_s(&["-v", "npm"]).as_slice()
        );
    }

    #[test]
    fn dangling_value_flag_does_not_panic() {
        let spec = OptionSpec::with_value_flags(&["-u"]);
        let args = vec_s(&["-u"]);
        assert!(spec.skip_to_positional(&args).is_empty());
        assert_eq!(spec.split_first_positional(&args), None);
    }

    #[test]
    fn match_value_handles_separate_and_equals_forms() {
        let spec = OptionSpec::with_value_flags(&["-S", "--split-string"]);

        let separate = vec_s(&["-S", "npm publish"]);
        let mut s1 = spec.scan(&separate);
        assert_eq!(
            s1.next_option()
                .unwrap()
                .match_value(&["-S", "--split-string"]),
            Some(Some("npm publish"))
        );

        let equals = vec_s(&["--split-string=npm publish"]);
        let mut s2 = spec.scan(&equals);
        assert_eq!(
            s2.next_option()
                .unwrap()
                .match_value(&["-S", "--split-string"]),
            Some(Some("npm publish"))
        );

        let attached = vec_s(&["-Snpm publish"]);
        let mut s3 = spec.scan(&attached);
        assert_eq!(
            s3.next_option()
                .unwrap()
                .match_value(&["-S", "--split-string"]),
            Some(Some("npm publish"))
        );

        let bundled = vec_s(&["-iS", "npm publish"]);
        let mut s4 = spec.scan(&bundled);
        assert_eq!(
            s4.next_option()
                .unwrap()
                .match_value(&["-S", "--split-string"]),
            Some(Some("npm publish"))
        );
    }

    #[test]
    fn bool_flag_honors_negation_exact_short_and_double_dash() {
        assert!(has_bool_flag(&vec_s(&["--dry-run"]), "dry-run", None, &[]));
        assert!(!has_bool_flag(
            &vec_s(&["--dry-run", "--dry-run=false"]),
            "dry-run",
            None,
            &[]
        ));
        assert!(!has_bool_flag(
            &vec_s(&["--dry-run", "--no-dry-run"]),
            "dry-run",
            None,
            &[]
        ));
        assert!(has_bool_flag(&vec_s(&["-n"]), "dry-run", Some('n'), &[]));
        // Attached short option values containing the letter must NOT match.
        assert!(!has_bool_flag(
            &vec_s(&["-Fjson"]),
            "dry-run",
            Some('n'),
            &[]
        ));
        assert!(!has_bool_flag(
            &vec_s(&["-pplugin"]),
            "dry-run",
            Some('n'),
            &[]
        ));
        assert!(!has_bool_flag(
            &vec_s(&["-tprod"]),
            "draft",
            Some('d'),
            &[]
        ));
        // Values passed to value-taking options must NOT be mistaken for exemption flags.
        assert!(!has_bool_flag(
            &vec_s(&["--title", "--draft", "--notes", "body"]),
            "draft",
            Some('d'),
            &["-t", "--title", "-n", "--notes"]
        ));
        assert!(!has_bool_flag(
            &vec_s(&["-pt", "--draft"]),
            "draft",
            Some('d'),
            &["-t", "--title"]
        ));
        assert!(!has_bool_flag(
            &vec_s(&["--", "--dry-run"]),
            "dry-run",
            Some('n'),
            &[]
        ));
        assert!(!has_bool_flag(
            &vec_s(&["-n=false"]),
            "dry-run",
            Some('n'),
            &[]
        ));
    }
}
