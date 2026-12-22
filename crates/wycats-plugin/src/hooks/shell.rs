use std::io::Cursor;

use brush_parser::ast::{
    self, AndOr, Command, CommandPrefixOrSuffixItem, CompoundCommand, CompoundList, Pipeline,
    SimpleCommand, Word,
};
use brush_parser::word::{self, WordPiece, WordPieceWithSource};
use brush_parser::{Parser, ParserOptions};

const MAX_RECURSION_DEPTH: usize = 8;

/// Extract every simple-command `argv` executed by a shell command string,
/// including commands inside pipelines, boolean lists, subshells, control flow,
/// command substitutions (`$(...)`, backticks), wrapper commands (`env`,
/// `sudo`, `command`, `timeout`, `npx`, `pnpm dlx`, ...), and static `sh -c` /
/// `eval` payloads.
///
/// Uses `brush-parser` for POSIX/bash AST parsing and falls back to a small
/// conservative quote-aware splitter if non-POSIX syntax (such as PowerShell)
/// fails to parse as bash.
pub fn extract_invocations(script: &str) -> Vec<Vec<String>> {
    let mut out = Vec::new();
    extract_into(script, 0, &mut out);
    out
}

fn extract_into(script: &str, depth: usize, out: &mut Vec<Vec<String>>) {
    if depth >= MAX_RECURSION_DEPTH || script.trim().is_empty() {
        return;
    }

    let options = ParserOptions::default();
    let mut parser = Parser::new(Cursor::new(script), &options);
    match parser.parse_program() {
        Ok(program) => {
            for complete in &program.complete_commands {
                walk_compound_list(complete, &options, depth, out);
            }
        }
        Err(_) => {
            for argv in fallback_split(script) {
                record_argv(argv, depth, out);
            }
        }
    }
}

fn walk_compound_list(
    list: &CompoundList,
    options: &ParserOptions,
    depth: usize,
    out: &mut Vec<Vec<String>>,
) {
    for item in &list.0 {
        walk_and_or_list(&item.0, options, depth, out);
    }
}

fn walk_and_or_list(
    list: &ast::AndOrList,
    options: &ParserOptions,
    depth: usize,
    out: &mut Vec<Vec<String>>,
) {
    walk_pipeline(&list.first, options, depth, out);
    for additional in &list.additional {
        match additional {
            AndOr::And(pipeline) | AndOr::Or(pipeline) => {
                walk_pipeline(pipeline, options, depth, out);
            }
        }
    }
}

fn walk_pipeline(
    pipeline: &Pipeline,
    options: &ParserOptions,
    depth: usize,
    out: &mut Vec<Vec<String>>,
) {
    for cmd in &pipeline.seq {
        walk_command(cmd, options, depth, out);
    }
}

fn walk_command(
    cmd: &Command,
    options: &ParserOptions,
    depth: usize,
    out: &mut Vec<Vec<String>>,
) {
    match cmd {
        Command::Simple(simple) => walk_simple_command(simple, options, depth, out),
        Command::Compound(compound, _redirects) => {
            walk_compound_command(compound, options, depth, out);
        }
        Command::Function(func) => {
            walk_compound_command(&func.body.0, options, depth, out);
        }
    }
}

fn walk_compound_command(
    compound: &CompoundCommand,
    options: &ParserOptions,
    depth: usize,
    out: &mut Vec<Vec<String>>,
) {
    match compound {
        CompoundCommand::BraceGroup(group) => {
            walk_compound_list(&group.list, options, depth, out);
        }
        CompoundCommand::Subshell(sub) => {
            walk_compound_list(&sub.list, options, depth, out);
        }
        CompoundCommand::ForClause(for_clause) => {
            if let Some(values) = &for_clause.values {
                for word in values {
                    let _ = resolve_word(word, options, depth, out);
                }
            }
            walk_compound_list(&for_clause.body.list, options, depth, out);
        }
        CompoundCommand::ArithmeticForClause(for_clause) => {
            walk_compound_list(&for_clause.body.list, options, depth, out);
        }
        CompoundCommand::CaseClause(case_clause) => {
            let _ = resolve_word(&case_clause.value, options, depth, out);
            for item in &case_clause.cases {
                if let Some(cmd) = &item.cmd {
                    walk_compound_list(cmd, options, depth, out);
                }
            }
        }
        CompoundCommand::IfClause(if_clause) => {
            walk_compound_list(&if_clause.condition, options, depth, out);
            walk_compound_list(&if_clause.then, options, depth, out);
            if let Some(elses) = &if_clause.elses {
                for else_clause in elses {
                    if let Some(cond) = &else_clause.condition {
                        walk_compound_list(cond, options, depth, out);
                    }
                    walk_compound_list(&else_clause.body, options, depth, out);
                }
            }
        }
        CompoundCommand::WhileClause(clause) | CompoundCommand::UntilClause(clause) => {
            walk_compound_list(&clause.0, options, depth, out);
            walk_compound_list(&clause.1.list, options, depth, out);
        }
        CompoundCommand::Coprocess(coproc) => {
            walk_command(&coproc.body, options, depth, out);
        }
        CompoundCommand::Arithmetic(_) | CompoundCommand::ExtendedTest(_) => {}
    }
}

fn walk_simple_command(
    simple: &SimpleCommand,
    options: &ParserOptions,
    depth: usize,
    out: &mut Vec<Vec<String>>,
) {
    if let Some(prefix) = &simple.prefix {
        for item in &prefix.0 {
            walk_prefix_item(item, options, depth, out);
        }
    }

    let mut argv = Vec::new();
    if let Some(word) = &simple.word_or_name {
        argv.push(resolve_word(word, options, depth, out));
    }

    if let Some(suffix) = &simple.suffix {
        for item in &suffix.0 {
            match item {
                CommandPrefixOrSuffixItem::Word(word) => {
                    argv.push(resolve_word(word, options, depth, out));
                }
                CommandPrefixOrSuffixItem::AssignmentWord(_, word) => {
                    argv.push(resolve_word(word, options, depth, out));
                }
                CommandPrefixOrSuffixItem::ProcessSubstitution(_, subshell) => {
                    walk_compound_list(&subshell.list, options, depth, out);
                }
                CommandPrefixOrSuffixItem::IoRedirect(_) => {}
            }
        }
    }

    if !argv.is_empty() {
        record_argv(argv, depth, out);
    }
}

fn walk_prefix_item(
    item: &CommandPrefixOrSuffixItem,
    options: &ParserOptions,
    depth: usize,
    out: &mut Vec<Vec<String>>,
) {
    match item {
        CommandPrefixOrSuffixItem::AssignmentWord(assignment, word) => {
            let _ = resolve_word(word, options, depth, out);
            match &assignment.value {
                ast::AssignmentValue::Scalar(scalar) => {
                    let _ = resolve_word(scalar, options, depth, out);
                }
                ast::AssignmentValue::Array(items) => {
                    for (k, v) in items {
                        if let Some(k) = k {
                            let _ = resolve_word(k, options, depth, out);
                        }
                        let _ = resolve_word(v, options, depth, out);
                    }
                }
            }
        }
        CommandPrefixOrSuffixItem::Word(word) => {
            let _ = resolve_word(word, options, depth, out);
        }
        CommandPrefixOrSuffixItem::ProcessSubstitution(_, subshell) => {
            walk_compound_list(&subshell.list, options, depth, out);
        }
        CommandPrefixOrSuffixItem::IoRedirect(_) => {}
    }
}

fn resolve_word(
    word: &Word,
    options: &ParserOptions,
    depth: usize,
    out: &mut Vec<Vec<String>>,
) -> String {
    if is_windows_drive_path(&word.value) {
        return strip_simple_quotes(&word.value);
    }
    match word::parse(&word.value, options) {
        Ok(pieces) => {
            let mut resolved = String::new();
            collect_word_pieces(&word.value, &pieces, depth, &mut resolved, out);
            resolved
        }
        Err(_) => strip_simple_quotes(&word.value),
    }
}

fn is_windows_drive_path(raw: &str) -> bool {
    let trimmed = raw.trim_matches(['"', '\'']);
    let bytes = trimmed.as_bytes();
    bytes.len() >= 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' && bytes[2] == b'\\'
}

fn collect_word_pieces(
    source: &str,
    pieces: &[WordPieceWithSource],
    depth: usize,
    buf: &mut String,
    out: &mut Vec<Vec<String>>,
) {
    for item in pieces {
        match &item.piece {
            WordPiece::Text(s)
            | WordPiece::SingleQuotedText(s)
            | WordPiece::AnsiCQuotedText(s) => buf.push_str(s),
            WordPiece::EscapeSequence(s) => {
                if let Some(rest) = s.strip_prefix('\\') {
                    buf.push_str(rest);
                } else {
                    buf.push_str(s);
                }
            }
            WordPiece::DoubleQuotedSequence(inner)
            | WordPiece::GettextDoubleQuotedSequence(inner) => {
                collect_word_pieces(source, inner, depth, buf, out);
            }
            WordPiece::CommandSubstitution(cmd)
            | WordPiece::BackquotedCommandSubstitution(cmd) => {
                extract_into(cmd, depth + 1, out);
                buf.push_str("$()");
            }
            WordPiece::TildeExpansion(_)
            | WordPiece::ParameterExpansion(_)
            | WordPiece::ArithmeticExpression(_) => {
                if let Some(raw) = source.get(item.start_index..item.end_index) {
                    buf.push_str(raw);
                }
            }
        }
    }
}

/// Normalize an executable name (strip directory path and Windows executable
/// extensions such as `.exe`, `.cmd`, `.bat`, `.ps1`, lowercase).
pub fn normalize_executable(raw: &str) -> String {
    let base = raw
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(raw)
        .to_ascii_lowercase();
    for ext in [".exe", ".cmd", ".bat", ".ps1", ".com"] {
        if let Some(stem) = base.strip_suffix(ext) {
            return stem.to_string();
        }
    }
    base
}

fn record_argv(argv: Vec<String>, depth: usize, out: &mut Vec<Vec<String>>) {
    if argv.is_empty() || depth >= MAX_RECURSION_DEPTH {
        return;
    }

    // Strip any leading VAR=VALUE assignments (e.g., from fallback or env).
    let mut start = 0;
    while start < argv.len() && is_env_assignment(&argv[start]) {
        start += 1;
    }
    if start >= argv.len() {
        return;
    }
    let slice = &argv[start..];
    out.push(slice.to_vec());

    let exe = normalize_executable(&slice[0]);
    let args = &slice[1..];

    match exe.as_str() {
        "env" => unwrap_env(args, depth, out),
        "sudo" | "doas" => unwrap_sudo(args, depth, out),
        "command" => unwrap_command_builtin(args, depth, out),
        "nohup" if !args.is_empty() => {
            record_argv(args.to_vec(), depth + 1, out);
        }
        "nice" => unwrap_single_value_flag(args, &["-n", "--adjustment"], depth, out),
        "time" => unwrap_bool_flags(args, &["-p", "-v"], depth, out),
        "exec" => unwrap_single_value_flag(args, &["-a"], depth, out),
        "timeout" => unwrap_timeout(args, depth, out),
        "npx" | "pnpx" | "bunx" => unwrap_package_runner(args, depth, out),
        "pnpm" | "yarn" if args.first().map(String::as_str) == Some("dlx") => {
            unwrap_package_runner(&args[1..], depth, out);
        }
        "uv" if args.first().map(String::as_str) == Some("run") => {
            unwrap_uv_run(&args[1..], depth, out);
        }
        "sh" | "bash" | "zsh" | "dash" | "ash" | "ksh" => {
            if let Some(script) = extract_shell_c_script(args) {
                extract_into(script, depth + 1, out);
            }
        }
        "eval" if !args.is_empty() => {
            let joined = args.join(" ");
            extract_into(&joined, depth + 1, out);
        }
        _ => {}
    }
}

fn is_env_assignment(token: &str) -> bool {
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

fn unwrap_env(args: &[String], depth: usize, out: &mut Vec<Vec<String>>) {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            i += 1;
            break;
        }
        if arg == "-S" || arg == "--split-string" {
            if let Some(script) = args.get(i + 1) {
                extract_into(script, depth + 1, out);
            }
            return;
        }
        if let Some(rest) = arg.strip_prefix("--split-string=") {
            extract_into(rest, depth + 1, out);
            return;
        }
        if matches!(arg, "-u" | "--unset" | "-C" | "--chdir") {
            i += 2;
            continue;
        }
        if arg.starts_with('-') || is_env_assignment(arg) {
            i += 1;
            continue;
        }
        break;
    }
    if i < args.len() {
        record_argv(args[i..].to_vec(), depth + 1, out);
    }
}

fn unwrap_sudo(args: &[String], depth: usize, out: &mut Vec<Vec<String>>) {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            i += 1;
            break;
        }
        if matches!(
            arg,
            "-u" | "--user" | "-g" | "--group" | "-C" | "-p" | "--prompt" | "-h" | "-T" | "-D"
        ) {
            i += 2;
            continue;
        }
        if arg.starts_with('-') || is_env_assignment(arg) {
            i += 1;
            continue;
        }
        break;
    }
    if i < args.len() {
        record_argv(args[i..].to_vec(), depth + 1, out);
    }
}

fn unwrap_command_builtin(args: &[String], depth: usize, out: &mut Vec<Vec<String>>) {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            i += 1;
            break;
        }
        // `command -v` / `command -V` inspects without executing.
        if arg == "-v" || arg == "-V" {
            return;
        }
        if arg.starts_with('-') {
            if arg.contains('v') || arg.contains('V') {
                return;
            }
            i += 1;
            continue;
        }
        break;
    }
    if i < args.len() {
        record_argv(args[i..].to_vec(), depth + 1, out);
    }
}

fn unwrap_single_value_flag(
    args: &[String],
    value_flags: &[&str],
    depth: usize,
    out: &mut Vec<Vec<String>>,
) {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            i += 1;
            break;
        }
        if value_flags.contains(&arg) {
            i += 2;
            continue;
        }
        if arg.starts_with('-') {
            i += 1;
            continue;
        }
        break;
    }
    if i < args.len() {
        record_argv(args[i..].to_vec(), depth + 1, out);
    }
}

fn unwrap_bool_flags(
    args: &[String],
    flags: &[&str],
    depth: usize,
    out: &mut Vec<Vec<String>>,
) {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            i += 1;
            break;
        }
        if flags.contains(&arg) {
            i += 1;
            continue;
        }
        break;
    }
    if i < args.len() {
        record_argv(args[i..].to_vec(), depth + 1, out);
    }
}

fn unwrap_timeout(args: &[String], depth: usize, out: &mut Vec<Vec<String>>) {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            i += 1;
            break;
        }
        if matches!(arg, "-s" | "--signal" | "-k" | "--kill-after") {
            i += 2;
            continue;
        }
        if arg.starts_with('-') {
            i += 1;
            continue;
        }
        // First non-flag token is the duration (e.g. `30s`, `60`).
        i += 1;
        break;
    }
    if i < args.len() {
        record_argv(args[i..].to_vec(), depth + 1, out);
    }
}

fn unwrap_package_runner(args: &[String], depth: usize, out: &mut Vec<Vec<String>>) {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            i += 1;
            break;
        }
        if matches!(arg, "-p" | "--package" | "--shell" | "-c" | "--call") {
            if matches!(arg, "-c" | "--call") {
                if let Some(script) = args.get(i + 1) {
                    extract_into(script, depth + 1, out);
                }
                return;
            }
            i += 2;
            continue;
        }
        if arg.starts_with('-') {
            i += 1;
            continue;
        }
        break;
    }
    if i < args.len() {
        // Strip version specifier from e.g. `npx vsce@latest publish` -> `vsce publish`.
        let mut inner = args[i..].to_vec();
        if let Some(first) = inner.first_mut() {
            *first = strip_package_version(first);
        }
        record_argv(inner, depth + 1, out);
    }
}

fn unwrap_uv_run(args: &[String], depth: usize, out: &mut Vec<Vec<String>>) {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            i += 1;
            break;
        }
        if matches!(
            arg,
            "--with" | "-w" | "--python" | "-p" | "--directory" | "--project" | "--package"
        ) {
            i += 2;
            continue;
        }
        if arg.starts_with('-') {
            i += 1;
            continue;
        }
        break;
    }
    if i < args.len() {
        record_argv(args[i..].to_vec(), depth + 1, out);
    }
}

fn strip_package_version(spec: &str) -> String {
    // Handle scoped packages like `@vscode/vsce@2.0.0` -> `vsce` and `vsce@latest` -> `vsce`.
    let without_scope = spec.rsplit('/').next().unwrap_or(spec);
    without_scope
        .split_once('@')
        .map_or_else(|| without_scope.to_string(), |(name, _)| name.to_string())
}

fn extract_shell_c_script(args: &[String]) -> Option<&str> {
    let mut i = 0;
    while i < args.len() {
        let arg = args[i].as_str();
        if arg == "--" {
            break;
        }
        if arg == "-o" || arg == "+o" {
            i += 2;
            continue;
        }
        if arg == "-c"
            || (arg.starts_with('-')
                && !arg.starts_with("--")
                && arg[1..].chars().all(|c| c.is_ascii_alphabetic())
                && arg.contains('c'))
        {
            return args.get(i + 1).map(String::as_str);
        }
        if !arg.starts_with('-') && !arg.starts_with('+') {
            break;
        }
        i += 1;
    }
    None
}

fn strip_simple_quotes(s: &str) -> String {
    if (s.starts_with('\'') && s.ends_with('\'') && s.len() >= 2)
        || (s.starts_with('"') && s.ends_with('"') && s.len() >= 2)
    {
        return s[1..s.len() - 1].to_string();
    }
    s.to_string()
}

/// Conservative quote-aware command splitter used only when `brush-parser`
/// rejects non-POSIX input (for example PowerShell or cmd.exe syntax on Windows).
fn fallback_split(input: &str) -> Vec<Vec<String>> {
    let mut commands: Vec<Vec<String>> = Vec::new();
    let mut current_cmd: Vec<String> = Vec::new();
    let mut current_tok = String::new();
    let mut in_single = false;
    let mut in_double = false;
    let mut chars = input.chars().peekable();

    let flush_tok = |tok: &mut String, cmd: &mut Vec<String>| {
        if !tok.is_empty() {
            cmd.push(std::mem::take(tok));
        }
    };
    let flush_cmd = |tok: &mut String, cmd: &mut Vec<String>, cmds: &mut Vec<Vec<String>>| {
        flush_tok(tok, cmd);
        if !cmd.is_empty() {
            cmds.push(std::mem::take(cmd));
        }
    };

    while let Some(ch) = chars.next() {
        if in_single {
            if ch == '\'' {
                in_single = false;
            } else {
                current_tok.push(ch);
            }
            continue;
        }
        if in_double {
            if ch == '"' {
                in_double = false;
            } else if ch == '\\' {
                if let Some(next) = chars.next() {
                    current_tok.push(next);
                }
            } else {
                current_tok.push(ch);
            }
            continue;
        }

        match ch {
            '\'' => in_single = true,
            '"' => in_double = true,
            '#' if current_tok.is_empty() => {
                for next in chars.by_ref() {
                    if next == '\n' {
                        break;
                    }
                }
                flush_cmd(&mut current_tok, &mut current_cmd, &mut commands);
            }
            ';' | '\n' | '\r' => {
                flush_cmd(&mut current_tok, &mut current_cmd, &mut commands);
            }
            '&' | '|' => {
                if chars.peek() == Some(&ch) {
                    chars.next();
                }
                flush_cmd(&mut current_tok, &mut current_cmd, &mut commands);
            }
            c if c.is_whitespace() => {
                flush_tok(&mut current_tok, &mut current_cmd);
            }
            _ => current_tok.push(ch),
        }
    }

    flush_cmd(&mut current_tok, &mut current_cmd, &mut commands);
    commands
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_pipelines_and_strips_env_prefixes() {
        let cmds = extract_invocations("NODE_ENV=production pnpm test && npm publish --access public");
        assert!(cmds.iter().any(|c| c == &["pnpm", "test"]));
        assert!(cmds.iter().any(|c| c == &["npm", "publish", "--access", "public"]));
    }

    #[test]
    fn ignores_comments_quotes_and_heredocs() {
        let cmds = extract_invocations(
            "git commit -m \"docs: npm publish\" # cargo publish\ncat <<'EOF'\npnpm publish\nEOF\n",
        );
        assert_eq!(cmds.len(), 2);
        assert_eq!(cmds[0][0], "git");
        assert_eq!(cmds[1][0], "cat");
    }

    #[test]
    fn inspects_command_substitution_and_sh_c() {
        let cmds = extract_invocations("echo \"$(npm publish)\" && sh -lc 'cargo publish'");
        assert!(cmds.iter().any(|c| c == &["npm", "publish"]));
        assert!(cmds.iter().any(|c| c == &["cargo", "publish"]));
    }

    #[test]
    fn unwraps_sudo_env_timeout_and_package_runners() {
        let cmds = extract_invocations(
            "sudo -E env FOO=1 timeout 30s npx -y @vscode/vsce@latest publish",
        );
        assert!(cmds.iter().any(|c| c == &["vsce", "publish"]));
    }

    #[test]
    fn command_v_does_not_unwrap_as_execution() {
        let cmds = extract_invocations("command -v npm");
        assert_eq!(cmds.len(), 1);
        assert_eq!(cmds[0], vec!["command", "-v", "npm"]);
    }
}
