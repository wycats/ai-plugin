use std::io::Cursor;

use brush_parser::ast::{
    self, AndOr, Command, CommandPrefixOrSuffixItem, CompoundCommand, CompoundList, Pipeline,
    SimpleCommand, Word,
};
use brush_parser::word::{self, WordPiece, WordPieceWithSource};
use brush_parser::{Parser, ParserOptions};

use super::cli_args::{OptionSpec, ScannedOption, is_env_assignment};

const MAX_RECURSION_DEPTH: usize = 8;

// Declarative CLI option grammars for transparent command wrappers.
const ENV_OPTS: OptionSpec =
    OptionSpec::with_value_flags(&["-u", "--unset", "-C", "--chdir", "-S", "--split-string"])
        .skip_env();
const SUDO_OPTS: OptionSpec = OptionSpec::with_value_flags(&[
    "-u", "--user", "-g", "--group", "-C", "-p", "--prompt", "-h", "-T", "-D",
])
.skip_env();
const COMMAND_OPTS: OptionSpec = OptionSpec::ANY_BOOL;
const NICE_OPTS: OptionSpec = OptionSpec::with_value_flags(&["-n", "--adjustment"]);
const TIME_OPTS: OptionSpec = OptionSpec::with_bool_flags(&["-p", "-v"]);
const EXEC_OPTS: OptionSpec = OptionSpec::with_value_flags(&["-a"]);
const TIMEOUT_OPTS: OptionSpec =
    OptionSpec::with_value_flags(&["-s", "--signal", "-k", "--kill-after"]);
const PACKAGE_RUNNER_OPTS: OptionSpec =
    OptionSpec::with_value_flags(&["-p", "--package", "--shell", "-c", "--call"]);
const UV_RUN_OPTS: OptionSpec = OptionSpec::with_value_flags(&[
    "--with", "-w", "--python", "-p", "--directory", "--project", "--package",
]);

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
    let mut extractor = Extractor::new();
    extractor.extract(script);
    extractor.out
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

struct Extractor {
    options: ParserOptions,
    depth: usize,
    out: Vec<Vec<String>>,
}

impl Extractor {
    fn new() -> Self {
        Self {
            options: ParserOptions::default(),
            depth: 0,
            out: Vec::new(),
        }
    }

    fn nested(&mut self, f: impl FnOnce(&mut Self)) {
        if self.depth + 1 >= MAX_RECURSION_DEPTH {
            return;
        }
        self.depth += 1;
        f(self);
        self.depth -= 1;
    }

    fn extract(&mut self, script: &str) {
        if self.depth >= MAX_RECURSION_DEPTH || script.trim().is_empty() {
            return;
        }

        let parsed = {
            let mut parser = Parser::new(Cursor::new(script), &self.options);
            parser.parse_program()
        };
        match parsed {
            Ok(program) => {
                for complete in &program.complete_commands {
                    self.walk_compound_list(complete);
                }
            }
            Err(_) => {
                for argv in fallback_split(script) {
                    self.record_argv(argv);
                }
            }
        }
    }

    // --- AST traversal ---

    fn walk_compound_list(&mut self, list: &CompoundList) {
        for item in &list.0 {
            self.walk_and_or_list(&item.0);
        }
    }

    fn walk_and_or_list(&mut self, list: &ast::AndOrList) {
        self.walk_pipeline(&list.first);
        for additional in &list.additional {
            match additional {
                AndOr::And(pipeline) | AndOr::Or(pipeline) => self.walk_pipeline(pipeline),
            }
        }
    }

    fn walk_pipeline(&mut self, pipeline: &Pipeline) {
        for cmd in &pipeline.seq {
            self.walk_command(cmd);
        }
    }

    fn walk_command(&mut self, cmd: &Command) {
        match cmd {
            Command::Simple(simple) => self.walk_simple_command(simple),
            Command::Compound(compound, redirects) => {
                self.walk_compound_command(compound);
                self.walk_redirects(redirects.as_ref());
            }
            Command::Function(func) => {
                self.walk_compound_command(&func.body.0);
                self.walk_redirects(func.body.1.as_ref());
            }
        }
    }

    fn walk_redirects(&mut self, redirects: Option<&ast::RedirectList>) {
        if let Some(redirects) = redirects {
            for redirect in &redirects.0 {
                self.walk_io_redirect(redirect);
            }
        }
    }

    fn walk_io_redirect(&mut self, redirect: &ast::IoRedirect) {
        match redirect {
            ast::IoRedirect::File(_, _, target) => match target {
                ast::IoFileRedirectTarget::Filename(word)
                | ast::IoFileRedirectTarget::Duplicate(word) => self.scan_word(word),
                ast::IoFileRedirectTarget::ProcessSubstitution(_, subshell) => {
                    self.walk_compound_list(&subshell.list);
                }
                ast::IoFileRedirectTarget::Fd(_) => {}
            },
            ast::IoRedirect::HereDocument(_, heredoc) => {
                // Only unquoted heredocs undergo parameter/command expansion;
                // quoted heredocs (`<<'EOF'`) are literal text and stay ignored.
                if heredoc.requires_expansion {
                    self.scan_heredoc_text(&heredoc.doc.value);
                }
            }
            ast::IoRedirect::HereString(_, word) | ast::IoRedirect::OutputAndError(word, _) => {
                self.scan_word(word);
            }
        }
    }

    fn walk_extended_test(&mut self, expr: &ast::ExtendedTestExpr) {
        match expr {
            ast::ExtendedTestExpr::And(lhs, rhs) | ast::ExtendedTestExpr::Or(lhs, rhs) => {
                self.walk_extended_test(lhs);
                self.walk_extended_test(rhs);
            }
            ast::ExtendedTestExpr::Not(inner) | ast::ExtendedTestExpr::Parenthesized(inner) => {
                self.walk_extended_test(inner);
            }
            ast::ExtendedTestExpr::UnaryTest(_, word) => self.scan_word(word),
            ast::ExtendedTestExpr::BinaryTest(_, lhs, rhs) => {
                self.scan_word(lhs);
                self.scan_word(rhs);
            }
        }
    }

    fn walk_compound_command(&mut self, compound: &CompoundCommand) {
        match compound {
            CompoundCommand::BraceGroup(group) => self.walk_compound_list(&group.list),
            CompoundCommand::Subshell(sub) => self.walk_compound_list(&sub.list),
            CompoundCommand::ForClause(clause) => {
                if let Some(values) = &clause.values {
                    for word in values {
                        self.scan_word(word);
                    }
                }
                self.walk_compound_list(&clause.body.list);
            }
            CompoundCommand::ArithmeticForClause(clause) => {
                for expr in [&clause.initializer, &clause.condition, &clause.updater]
                    .into_iter()
                    .flatten()
                {
                    self.scan_heredoc_text(&expr.value);
                }
                self.walk_compound_list(&clause.body.list);
            }
            CompoundCommand::CaseClause(clause) => {
                self.scan_word(&clause.value);
                for item in &clause.cases {
                    for pattern in &item.patterns {
                        self.scan_word(pattern);
                    }
                    if let Some(cmd) = &item.cmd {
                        self.walk_compound_list(cmd);
                    }
                }
            }
            CompoundCommand::IfClause(clause) => {
                self.walk_compound_list(&clause.condition);
                self.walk_compound_list(&clause.then);
                if let Some(elses) = &clause.elses {
                    for else_clause in elses {
                        if let Some(cond) = &else_clause.condition {
                            self.walk_compound_list(cond);
                        }
                        self.walk_compound_list(&else_clause.body);
                    }
                }
            }
            CompoundCommand::WhileClause(clause) | CompoundCommand::UntilClause(clause) => {
                self.walk_compound_list(&clause.0);
                self.walk_compound_list(&clause.1.list);
            }
            CompoundCommand::Coprocess(coproc) => self.walk_command(&coproc.body),
            CompoundCommand::Arithmetic(arith) => self.scan_heredoc_text(&arith.expr.value),
            CompoundCommand::ExtendedTest(test) => self.walk_extended_test(&test.expr),
        }
    }

    fn walk_simple_command(&mut self, simple: &SimpleCommand) {
        if let Some(prefix) = &simple.prefix {
            for item in &prefix.0 {
                self.walk_prefix_item(item);
            }
        }

        let mut argv = Vec::new();
        if let Some(word) = &simple.word_or_name {
            argv.push(self.resolve_word(word));
        }

        if let Some(suffix) = &simple.suffix {
            for item in &suffix.0 {
                match item {
                    CommandPrefixOrSuffixItem::Word(word)
                    | CommandPrefixOrSuffixItem::AssignmentWord(_, word) => {
                        argv.push(self.resolve_word(word));
                    }
                    CommandPrefixOrSuffixItem::ProcessSubstitution(_, subshell) => {
                        self.walk_compound_list(&subshell.list);
                    }
                    CommandPrefixOrSuffixItem::IoRedirect(redirect) => {
                        self.walk_io_redirect(redirect);
                    }
                }
            }
        }

        if !argv.is_empty() {
            self.record_argv(argv);
        }
    }

    fn walk_prefix_item(&mut self, item: &CommandPrefixOrSuffixItem) {
        match item {
            CommandPrefixOrSuffixItem::AssignmentWord(assignment, word) => {
                self.scan_word(word);
                match &assignment.value {
                    ast::AssignmentValue::Scalar(scalar) => self.scan_word(scalar),
                    ast::AssignmentValue::Array(items) => {
                        for (k, v) in items {
                            if let Some(k) = k {
                                self.scan_word(k);
                            }
                            self.scan_word(v);
                        }
                    }
                }
            }
            CommandPrefixOrSuffixItem::Word(word) => self.scan_word(word),
            CommandPrefixOrSuffixItem::ProcessSubstitution(_, subshell) => {
                self.walk_compound_list(&subshell.list);
            }
            CommandPrefixOrSuffixItem::IoRedirect(redirect) => self.walk_io_redirect(redirect),
        }
    }

    /// Scan a word for embedded command substitutions when its resolved text is not needed.
    fn scan_word(&mut self, word: &Word) {
        let _ = self.resolve_word(word);
    }

    fn scan_word_text(&mut self, text: &str) {
        self.nested(|e| {
            if let Ok(pieces) = word::parse(text, &e.options) {
                let mut ignored = String::new();
                e.collect_word_pieces(text, &pieces, false, &mut ignored);
            }
        });
    }

    /// Scan text whose expansion rules match double-quoted / unquoted heredoc
    /// or arithmetic contexts (`$`, backticks, and `\` expand; `'` is literal).
    fn scan_heredoc_text(&mut self, text: &str) {
        self.nested(|e| {
            if let Ok(pieces) = word::parse_heredoc(text, &e.options) {
                let mut ignored = String::new();
                e.collect_word_pieces(text, &pieces, true, &mut ignored);
            }
        });
    }

    fn scan_parameter_expr(&mut self, expr: &word::ParameterExpr, in_double_quotes: bool) {
        let scan_param = |e: &mut Self, param: &word::Parameter| {
            if let word::Parameter::NamedWithIndex { index, .. } = param {
                e.scan_heredoc_text(index);
            }
        };
        let scan_subword = |e: &mut Self, text: &str| {
            if in_double_quotes {
                e.scan_heredoc_text(text);
            } else {
                e.scan_word_text(text);
            }
        };

        match expr {
            word::ParameterExpr::Parameter { parameter, .. }
            | word::ParameterExpr::ParameterLength { parameter, .. }
            | word::ParameterExpr::Transform { parameter, .. } => {
                scan_param(self, parameter);
            }
            word::ParameterExpr::UseDefaultValues {
                parameter,
                default_value: value,
                ..
            }
            | word::ParameterExpr::AssignDefaultValues {
                parameter,
                default_value: value,
                ..
            }
            | word::ParameterExpr::IndicateErrorIfNullOrUnset {
                parameter,
                error_message: value,
                ..
            }
            | word::ParameterExpr::UseAlternativeValue {
                parameter,
                alternative_value: value,
                ..
            }
            | word::ParameterExpr::RemoveSmallestSuffixPattern {
                parameter,
                pattern: value,
                ..
            }
            | word::ParameterExpr::RemoveLargestSuffixPattern {
                parameter,
                pattern: value,
                ..
            }
            | word::ParameterExpr::RemoveSmallestPrefixPattern {
                parameter,
                pattern: value,
                ..
            }
            | word::ParameterExpr::RemoveLargestPrefixPattern {
                parameter,
                pattern: value,
                ..
            }
            | word::ParameterExpr::UppercaseFirstChar {
                parameter,
                pattern: value,
                ..
            }
            | word::ParameterExpr::UppercasePattern {
                parameter,
                pattern: value,
                ..
            }
            | word::ParameterExpr::LowercaseFirstChar {
                parameter,
                pattern: value,
                ..
            }
            | word::ParameterExpr::LowercasePattern {
                parameter,
                pattern: value,
                ..
            } => {
                scan_param(self, parameter);
                if let Some(text) = value {
                    scan_subword(self, text);
                }
            }
            word::ParameterExpr::Substring {
                parameter,
                offset,
                length,
                ..
            } => {
                scan_param(self, parameter);
                self.scan_heredoc_text(&offset.value);
                if let Some(len) = length {
                    self.scan_heredoc_text(&len.value);
                }
            }
            word::ParameterExpr::ReplaceSubstring {
                parameter,
                pattern,
                replacement,
                ..
            } => {
                scan_param(self, parameter);
                scan_subword(self, pattern);
                if let Some(rep) = replacement {
                    scan_subword(self, rep);
                }
            }
            word::ParameterExpr::VariableNames { .. } | word::ParameterExpr::MemberKeys { .. } => {}
        }
    }

    fn resolve_word(&mut self, word: &Word) -> String {
        // Preserve literal backslashes in Windows drive paths (e.g. `C:\nodejs\npm.cmd`);
        // POSIX word parsing would strip them as escape characters.
        if is_windows_drive_path(&word.value) {
            return strip_simple_quotes(&word.value);
        }
        match word::parse(&word.value, &self.options) {
            Ok(pieces) => {
                let mut resolved = String::new();
                self.collect_word_pieces(&word.value, &pieces, false, &mut resolved);
                resolved
            }
            Err(_) => strip_simple_quotes(&word.value),
        }
    }

    fn collect_word_pieces(
        &mut self,
        source: &str,
        pieces: &[WordPieceWithSource],
        in_double_quotes: bool,
        buf: &mut String,
    ) {
        for item in pieces {
            match &item.piece {
                WordPiece::Text(s)
                | WordPiece::SingleQuotedText(s)
                | WordPiece::AnsiCQuotedText(s) => buf.push_str(s),
                WordPiece::EscapeSequence(s) => {
                    buf.push_str(s.strip_prefix('\\').unwrap_or(s));
                }
                WordPiece::DoubleQuotedSequence(inner)
                | WordPiece::GettextDoubleQuotedSequence(inner) => {
                    self.collect_word_pieces(source, inner, true, buf);
                }
                WordPiece::CommandSubstitution(cmd)
                | WordPiece::BackquotedCommandSubstitution(cmd) => {
                    self.nested(|e| e.extract(cmd));
                    buf.push_str("$()");
                }
                WordPiece::ParameterExpansion(expr) => {
                    if let Some(raw) = source.get(item.start_index..item.end_index) {
                        buf.push_str(raw);
                    }
                    self.scan_parameter_expr(expr, in_double_quotes);
                }
                WordPiece::ArithmeticExpression(expr) => {
                    if let Some(raw) = source.get(item.start_index..item.end_index) {
                        buf.push_str(raw);
                    }
                    self.scan_heredoc_text(&expr.value);
                }
                WordPiece::TildeExpansion(_) => {
                    if let Some(raw) = source.get(item.start_index..item.end_index) {
                        buf.push_str(raw);
                    }
                }
            }
        }
    }

    // --- Recording & wrapper unwrapping ---

    fn record_argv(&mut self, argv: Vec<String>) {
        if self.depth >= MAX_RECURSION_DEPTH {
            return;
        }

        // Strip leading `VAR=VALUE` assignments (e.g., from fallback splitting or `env`).
        let Some(start) = argv.iter().position(|tok| !is_env_assignment(tok)) else {
            return;
        };

        let slice = &argv[start..];
        self.out.push(slice.to_vec());

        let exe = normalize_executable(&slice[0]);
        self.unwrap_invocation(&exe, &slice[1..]);
    }

    fn unwrap_argv(&mut self, inner: &[String]) {
        if !inner.is_empty() {
            self.nested(|e| e.record_argv(inner.to_vec()));
        }
    }

    fn unwrap_invocation(&mut self, exe: &str, args: &[String]) {
        match exe {
            "env" => self.unwrap_env(args),
            "sudo" | "doas" => self.unwrap_argv(SUDO_OPTS.skip_to_positional(args)),
            "command" => self.unwrap_command_builtin(args),
            "nohup" => self.unwrap_argv(args),
            "nice" => self.unwrap_argv(NICE_OPTS.skip_to_positional(args)),
            "time" => self.unwrap_argv(TIME_OPTS.skip_to_positional(args)),
            "exec" => self.unwrap_argv(EXEC_OPTS.skip_to_positional(args)),
            "timeout" => {
                // First positional is the duration (e.g. `30s`); the wrapped command follows it.
                if let Some((_duration, inner)) = TIMEOUT_OPTS.split_first_positional(args) {
                    self.unwrap_argv(inner);
                }
            }
            "npx" | "pnpx" | "bunx" => self.unwrap_package_runner(args),
            "pnpm" | "yarn" if args.first().map(String::as_str) == Some("dlx") => {
                self.unwrap_package_runner(&args[1..]);
            }
            "uv" if args.first().map(String::as_str) == Some("run") => {
                self.unwrap_argv(UV_RUN_OPTS.skip_to_positional(&args[1..]));
            }
            "sh" | "bash" | "zsh" | "dash" | "ash" | "ksh" => {
                if let Some(script) = extract_shell_c_script(args) {
                    self.nested(|e| e.extract(script));
                }
            }
            "eval" if !args.is_empty() => {
                let joined = args.join(" ");
                self.nested(|e| e.extract(&joined));
            }
            _ => {}
        }
    }

    fn unwrap_env(&mut self, args: &[String]) {
        let mut scanner = ENV_OPTS.scan(args);
        while let Some(opt) = scanner.next_option() {
            if let Some(split_val) = opt.match_value(&["-S", "--split-string"]) {
                if let Some(script) = split_val {
                    // `env -S S [ARG]...` splits `S` into arguments and appends
                    // the remaining trailing arguments before executing.
                    let mut combined = split_env_string(script);
                    combined.extend(scanner.remaining().iter().cloned());
                    self.nested(|e| e.unwrap_env(&combined));
                }
                return;
            }
        }
        self.unwrap_argv(scanner.remaining());
    }

    fn unwrap_command_builtin(&mut self, args: &[String]) {
        let mut scanner = COMMAND_OPTS.scan(args);
        while let Some(opt) = scanner.next_option() {
            // `command -v` / `command -V` inspects without executing.
            if let ScannedOption::Single(flag) = opt
                && flag.contains(['v', 'V'])
            {
                return;
            }
        }
        self.unwrap_argv(scanner.remaining());
    }

    fn unwrap_package_runner(&mut self, args: &[String]) {
        match scan_script_or_argv(PACKAGE_RUNNER_OPTS, args, &["-c", "--call"]) {
            ScriptOrArgv::Script(Some(script)) => self.nested(|e| e.extract(script)),
            ScriptOrArgv::Script(None) => {}
            ScriptOrArgv::Argv(inner) if !inner.is_empty() => {
                // Strip scope and version specifier (e.g. `@vscode/vsce@latest` -> `vsce`).
                let mut owned = inner.to_vec();
                owned[0] = strip_package_version(&owned[0]);
                self.nested(|e| e.record_argv(owned));
            }
            ScriptOrArgv::Argv(_) => {}
        }
    }
}

enum ScriptOrArgv<'a> {
    Script(Option<&'a str>),
    Argv(&'a [String]),
}

fn scan_script_or_argv<'a>(
    spec: OptionSpec,
    args: &'a [String],
    script_flags: &[&str],
) -> ScriptOrArgv<'a> {
    let mut scanner = spec.scan(args);
    while let Some(opt) = scanner.next_option() {
        if let Some(script) = opt.match_value(script_flags) {
            return ScriptOrArgv::Script(script);
        }
    }
    ScriptOrArgv::Argv(scanner.remaining())
}

fn is_windows_drive_path(raw: &str) -> bool {
    let trimmed = raw.trim_matches(['"', '\'']);
    let bytes = trimmed.as_bytes();
    bytes.len() >= 3 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' && bytes[2] == b'\\'
}

fn strip_package_version(spec: &str) -> String {
    // Handle scoped packages like `@vscode/vsce@2.0.0` -> `vsce` and `vsce@latest` -> `vsce`.
    let without_scope = spec.rsplit('/').next().unwrap_or(spec);
    without_scope
        .split_once('@')
        .map_or_else(|| without_scope.to_string(), |(name, _)| name.to_string())
}

/// Extract the script argument from `sh -c <script>` (including combined short
/// flags such as `-lc`, skipping `-o`/`+o` option values and `+` flags).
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
        if let Some(flags) = arg.strip_prefix('-')
            && !flags.starts_with('-')
            && flags.chars().all(|c| c.is_ascii_alphabetic())
            && flags.contains('c')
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

/// Split an `env -S` string into argv tokens, honoring single quotes, double
/// quotes, and backslash escapes without interpreting shell control operators.
fn split_env_string(input: &str) -> Vec<String> {
    enum Quote {
        None,
        Single,
        Double,
    }

    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut quote = Quote::None;
    let mut chars = input.chars();

    while let Some(ch) = chars.next() {
        match quote {
            Quote::Single => {
                if ch == '\'' {
                    quote = Quote::None;
                } else {
                    current.push(ch);
                }
            }
            Quote::Double => {
                if ch == '"' {
                    quote = Quote::None;
                } else if ch == '\\' {
                    if let Some(next) = chars.next() {
                        current.push(next);
                    }
                } else {
                    current.push(ch);
                }
            }
            Quote::None => match ch {
                '\'' => quote = Quote::Single,
                '"' => quote = Quote::Double,
                '\\' => {
                    if let Some(next) = chars.next() {
                        current.push(next);
                    }
                }
                c if c.is_whitespace() => {
                    if !current.is_empty() {
                        tokens.push(std::mem::take(&mut current));
                    }
                }
                _ => current.push(ch),
            },
        }
    }
    if !current.is_empty() {
        tokens.push(current);
    }
    tokens
}

fn strip_simple_quotes(s: &str) -> String {
    s.strip_prefix('\'')
        .and_then(|rest| rest.strip_suffix('\''))
        .or_else(|| s.strip_prefix('"').and_then(|rest| rest.strip_suffix('"')))
        .unwrap_or(s)
        .to_string()
}

/// Conservative quote-aware command splitter used only when `brush-parser`
/// rejects non-POSIX input (for example PowerShell or cmd.exe syntax on Windows).
fn fallback_split(input: &str) -> Vec<Vec<String>> {
    enum Quote {
        None,
        Single,
        Double,
    }

    let mut commands: Vec<Vec<String>> = Vec::new();
    let mut current_cmd: Vec<String> = Vec::new();
    let mut current_tok = String::new();
    let mut quote = Quote::None;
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
        match quote {
            Quote::Single => {
                if ch == '\'' {
                    quote = Quote::None;
                } else {
                    current_tok.push(ch);
                }
            }
            Quote::Double => {
                if ch == '"' {
                    quote = Quote::None;
                } else if ch == '\\' {
                    if let Some(next) = chars.next() {
                        current_tok.push(next);
                    }
                } else {
                    current_tok.push(ch);
                }
            }
            Quote::None => match ch {
                '\'' => quote = Quote::Single,
                '"' => quote = Quote::Double,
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
            },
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
        let cmds =
            extract_invocations("NODE_ENV=production pnpm test && npm publish --access public");
        assert!(cmds.iter().any(|c| c == &["pnpm", "test"]));
        assert!(
            cmds.iter()
                .any(|c| c == &["npm", "publish", "--access", "public"])
        );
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
    fn unwraps_timeout_after_double_dash_and_env_split_string() {
        let cmds = extract_invocations("timeout -- 30s env -S 'npm publish'");
        assert!(cmds.iter().any(|c| c == &["npm", "publish"]));

        let trailing = extract_invocations("env -S 'npm' publish");
        assert!(trailing.iter().any(|c| c == &["npm", "publish"]));

        let prefixed = extract_invocations("env -S 'FOO=1 -u HOME npm --prefix pkg' publish");
        assert!(
            prefixed
                .iter()
                .any(|c| c == &["npm", "--prefix", "pkg", "publish"])
        );
    }

    #[test]
    fn inspects_redirections_expanding_heredocs_and_expansions() {
        let redir = extract_invocations("cat > \"$(npm publish)\"");
        assert!(redir.iter().any(|c| c == &["npm", "publish"]));

        let compound_redir = extract_invocations("{ echo hi; } > \"$(cargo publish)\"");
        assert!(compound_redir.iter().any(|c| c == &["cargo", "publish"]));

        let expanding_heredoc = extract_invocations("cat <<EOF\n$(pnpm publish)\nEOF\n");
        assert!(expanding_heredoc.iter().any(|c| c == &["pnpm", "publish"]));

        let quoted_heredoc = extract_invocations("cat <<'EOF'\n$(pnpm publish)\nEOF\n");
        assert!(!quoted_heredoc.iter().any(|c| c == &["pnpm", "publish"]));

        let param_exp = extract_invocations("echo \"${TOKEN:-$(npm publish)}\"");
        assert!(param_exp.iter().any(|c| c == &["npm", "publish"]));

        let arith_exp = extract_invocations("echo \"$(( $(cargo publish) ))\"");
        assert!(arith_exp.iter().any(|c| c == &["cargo", "publish"]));

        let ext_test = extract_invocations("[[ $(npm publish) == ok ]]");
        assert!(ext_test.iter().any(|c| c == &["npm", "publish"]));

        let case_pat = extract_invocations("case x in \"$(npm publish)\") :;; esac");
        assert!(case_pat.iter().any(|c| c == &["npm", "publish"]));
    }

    #[test]
    fn command_v_does_not_unwrap_as_execution() {
        let cmds = extract_invocations("command -v npm");
        assert_eq!(cmds.len(), 1);
        assert_eq!(cmds[0], vec!["command", "-v", "npm"]);
    }
}
