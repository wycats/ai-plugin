use std::io::{self, Read, Write};
use std::path::PathBuf;
use std::process::ExitCode;

use clap::{Parser, Subcommand};
use wycats_plugin::claude_guidance::{self, GuidanceAction};
use wycats_plugin::{doctor, hooks, self_update, session_start};

#[derive(Debug, Parser)]
#[command(
    name = "wycats-plugin",
    version,
    about = "Cross-host runtime for wycats/ai-plugin hooks, session-start guidance, and Claude project setup."
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Debug, Subcommand)]
enum Commands {
    /// Run a deterministic policy hook reading host JSON from stdin.
    Hook {
        #[command(subcommand)]
        hook: HookCommand,
    },
    /// Emit the SessionStart persistent-guidance JSON envelope for VS Code and Codex.
    SessionStart {
        /// Installed plugin root directory (defaults to PLUGIN_ROOT, CLAUDE_PLUGIN_ROOT, or cwd).
        #[arg(long)]
        plugin_root: Option<PathBuf>,
    },
    /// Install, remove, or repair Claude Code project persistent guidance.
    ClaudeGuidance {
        #[command(subcommand)]
        action: ClaudeGuidanceCommand,
    },
    /// Check binary installation, PATH visibility, and detected host plugins.
    Doctor {
        /// Emit machine-readable JSON output.
        #[arg(long)]
        json: bool,
    },
    /// Update wycats-plugin using the companion dist updater when installed.
    SelfUpdate {
        /// Check whether an update is available without installing it.
        #[arg(long)]
        check: bool,
    },
}

#[derive(Debug, Subcommand)]
enum HookCommand {
    /// Guard direct package and release publication commands on PreToolUse.
    PublishGuard,
}

#[derive(Debug, Subcommand)]
enum ClaudeGuidanceCommand {
    /// Install or refresh managed persistent guidance in a project.
    Install {
        /// Project directory containing (or to contain) CLAUDE.md.
        #[arg(long)]
        project: PathBuf,
        /// Installed plugin root directory (defaults to PLUGIN_ROOT, CLAUDE_PLUGIN_ROOT, or cwd).
        #[arg(long)]
        plugin_root: Option<PathBuf>,
        /// Preview changes without writing files, locks, or journals.
        #[arg(long)]
        dry_run: bool,
    },
    /// Remove managed persistent guidance from a project.
    Remove {
        /// Project directory containing CLAUDE.md.
        #[arg(long)]
        project: PathBuf,
        /// Installed plugin root directory (defaults to PLUGIN_ROOT, CLAUDE_PLUGIN_ROOT, or cwd).
        #[arg(long)]
        plugin_root: Option<PathBuf>,
        /// Preview removal without modifying files.
        #[arg(long)]
        dry_run: bool,
    },
    /// Save a recovery copy and restore managed persistent guidance in a project.
    Repair {
        /// Project directory containing CLAUDE.md.
        #[arg(long)]
        project: PathBuf,
        /// Installed plugin root directory (defaults to PLUGIN_ROOT, CLAUDE_PLUGIN_ROOT, or cwd).
        #[arg(long)]
        plugin_root: Option<PathBuf>,
        /// Preview repair without creating recovery backups or modifying files.
        #[arg(long)]
        dry_run: bool,
    },
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    match dispatch(cli.command) {
        Ok(code) => code,
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}

fn dispatch(command: Commands) -> Result<ExitCode, String> {
    match command {
        Commands::Hook {
            hook: HookCommand::PublishGuard,
        } => {
            let mut input = String::new();
            io::stdin()
                .read_to_string(&mut input)
                .map_err(|e| format!("failed to read hook stdin: {e}"))?;
            let output = hooks::run_publish_guard_json(&input).map_err(|e| e.to_string())?;
            if !output.is_empty() {
                io::stdout()
                    .write_all(output.as_bytes())
                    .map_err(|e| format!("failed to write hook stdout: {e}"))?;
            }
            Ok(ExitCode::SUCCESS)
        }
        Commands::SessionStart { plugin_root } => {
            let root =
                session_start::resolve_plugin_root(plugin_root.as_deref()).map_err(|e| e.to_string())?;
            let output = session_start::run_session_start(&root).map_err(|e| e.to_string())?;
            io::stdout()
                .write_all(output.as_bytes())
                .map_err(|e| format!("failed to write session-start stdout: {e}"))?;
            Ok(ExitCode::SUCCESS)
        }
        Commands::ClaudeGuidance { action } => {
            let (kind, project, plugin_root, dry_run) = match action {
                ClaudeGuidanceCommand::Install {
                    project,
                    plugin_root,
                    dry_run,
                } => (GuidanceAction::Install, project, plugin_root, dry_run),
                ClaudeGuidanceCommand::Remove {
                    project,
                    plugin_root,
                    dry_run,
                } => (GuidanceAction::Remove, project, plugin_root, dry_run),
                ClaudeGuidanceCommand::Repair {
                    project,
                    plugin_root,
                    dry_run,
                } => (GuidanceAction::Repair, project, plugin_root, dry_run),
            };
            claude_guidance::run(kind, &project, plugin_root.as_deref(), dry_run)
                .map_err(|e| e.to_string())?;
            Ok(ExitCode::SUCCESS)
        }
        Commands::Doctor { json } => {
            doctor::run(json).map_err(|e| e.to_string())?;
            Ok(ExitCode::SUCCESS)
        }
        Commands::SelfUpdate { check } => {
            self_update::run(check).map_err(|e| e.to_string())
        }
    }
}
