pub mod files;

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use thiserror::Error;

use crate::session_start::{
    SessionStartError, canonicalize_clean, render_persistent_instructions, resolve_plugin_root,
};
use files::{
    GuidanceContents, GuidanceFileError, GuidancePaths, IoResultExt, PathKind, check_path,
    commit_change, read_contents, resume_pending_change, save_recovery_copy,
    with_guidance_operation,
};

const MARKER: &str = "<!-- wycats:persistent-instructions -->";
const CLOSING_MARKER: &str = "<!-- /wycats:persistent-instructions -->";
const IMPORT_LINE: &str = "@.claude/wycats/persistent-instructions.md";
const BASE_BLOCK: &str = concat!(
    "<!-- wycats:persistent-instructions -->\n",
    "@.claude/wycats/persistent-instructions.md\n",
    "<!-- /wycats:persistent-instructions -->\n",
);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GuidanceAction {
    Install,
    Remove,
    Repair,
}

impl GuidanceAction {
    const fn verb(self, dry_run: bool) -> &'static str {
        match (self, dry_run) {
            (Self::Install, true) => "Would install",
            (Self::Install, false) => "Installing",
            (Self::Remove, true) => "Would remove",
            (Self::Remove, false) => "Removing",
            (Self::Repair, true) => "Would repair",
            (Self::Repair, false) => "Repairing",
        }
    }
}

#[derive(Debug, Error)]
pub enum GuidanceError {
    #[error("{0}")]
    Message(String),
    #[error(transparent)]
    Files(#[from] GuidanceFileError),
    #[error(transparent)]
    SessionStart(#[from] SessionStartError),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct InstallationRecord {
    version: u32,
    import_block: String,
    created_claude_md: bool,
    content_hash: String,
    plugin_root: String,
}

pub fn run(
    action: GuidanceAction,
    project: &Path,
    plugin_root: Option<&Path>,
    dry_run: bool,
) -> Result<(), GuidanceError> {
    let resolved_plugin_root = resolve_plugin_root(plugin_root)?;
    let paths = project_paths(project)?;

    with_guidance_operation(&paths, dry_run, || {
        resume_pending_change(&paths, dry_run)?;
        let before = read_contents(&paths)?;
        let Some(after) = plan_change(action, &paths, &before, &resolved_plugin_root)? else {
            println!("No wycats guidance installed in {}", paths.root.display());
            return Ok(());
        };

        println!(
            "{} guidance in {}\nImport: {}\nGenerated prose: {}",
            action.verb(dry_run),
            paths.root.display(),
            paths.claude.display(),
            paths.body.display()
        );
        if action == GuidanceAction::Repair {
            println!(
                "Save the current managed files in .claude/wycats/recovery/ before refreshing the installation."
            );
        }
        if dry_run {
            return Ok(());
        }
        if action == GuidanceAction::Repair {
            let backup = save_recovery_copy(&paths, &before)?;
            println!("Recovery copy: {}", backup.display());
        }
        commit_change(&paths, before, after)?;
        if action != GuidanceAction::Remove {
            println!(
                "Restart or resume Claude to load the updated instructions. Rerun install after plugin updates; run remove before uninstalling the plugin."
            );
        }
        Ok(())
    })
}

/// Compute the target managed-file snapshot for `action`, returning `None` only
/// when `Remove` finds no existing installation.
fn plan_change(
    action: GuidanceAction,
    paths: &GuidancePaths,
    before: &GuidanceContents,
    plugin_root: &Path,
) -> Result<Option<GuidanceContents>, GuidanceError> {
    let (record, claude, import_block) = match action {
        GuidanceAction::Remove => {
            let Some(record) = assert_managed_contents(paths, before)? else {
                return Ok(None);
            };
            let remaining = before
                .claude
                .as_deref()
                .unwrap_or("")
                .replacen(&record.import_block, "", 1);
            return Ok(Some(GuidanceContents {
                claude: (!record.created_claude_md || !remaining.is_empty()).then_some(remaining),
                body: None,
                record: None,
            }));
        }
        GuidanceAction::Install => {
            let record = assert_managed_contents(paths, before)?;
            let (claude, import_block) = match &record {
                Some(rec) => (before.claude.clone(), rec.import_block.clone()),
                None => {
                    let block = new_import_block(before.claude.as_deref());
                    (
                        Some(format!("{}{block}", before.claude.as_deref().unwrap_or(""))),
                        block,
                    )
                }
            };
            (record, claude, import_block)
        }
        GuidanceAction::Repair => {
            let record = before
                .record
                .as_deref()
                .and_then(|s| parse_installation_record(s).ok());
            let (repaired_claude, import_block) =
                repaired_import(before.claude.as_deref(), record.as_ref())?;
            (record, Some(repaired_claude), import_block)
        }
    };

    let body = rendered_guidance(plugin_root)?;
    let created_claude_md = record
        .as_ref()
        .map_or(before.claude.is_none(), |r| r.created_claude_md);
    Ok(Some(installation_contents(
        &body,
        claude,
        import_block,
        created_claude_md,
        plugin_root,
    )))
}

fn project_paths(project: &Path) -> Result<GuidancePaths, GuidanceError> {
    let root = canonicalize_clean(project).at(project)?;
    let meta = fs::symlink_metadata(&root).at(&root)?;
    if !meta.is_dir() {
        return Err(GuidanceError::Message(format!(
            "Project is not a directory: {}",
            root.display()
        )));
    }

    // A symlink here could redirect project writes into user-wide instructions.
    let paths = GuidancePaths::from_root(root);
    check_path(&paths.root.join(".claude"), PathKind::Directory)?;
    check_path(&paths.directory, PathKind::Directory)?;
    Ok(paths)
}

fn assert_managed_contents(
    paths: &GuidancePaths,
    contents: &GuidanceContents,
) -> Result<Option<InstallationRecord>, GuidanceError> {
    let Some(saved) = contents.record.as_deref() else {
        if contents.body.is_some() || has_import_trace(contents.claude.as_deref()) {
            return Err(GuidanceError::Message(format!(
                "Existing guidance has no installation record at {}. Use repair to preserve a recovery copy and establish a new installation.",
                paths.record.display()
            )));
        }
        return Ok(None);
    };

    let record = parse_installation_record(saved)?;
    if contents
        .body
        .as_deref()
        .is_none_or(|body| digest(body) != record.content_hash)
    {
        return Err(GuidanceError::Message(format!(
            "Generated guidance was changed or removed: {}. Use repair to save a recovery copy and refresh it before updating or removing this installation.",
            paths.body.display()
        )));
    }
    if contents
        .claude
        .as_deref()
        .is_none_or(|claude| !has_intact_import(claude, &record.import_block))
    {
        return Err(GuidanceError::Message(format!(
            "The managed import was changed or removed in {}. Use repair to preserve a recovery copy and restore an unambiguous marked import.",
            paths.claude.display()
        )));
    }

    Ok(Some(record))
}

fn repaired_import(
    claude: Option<&str>,
    record: Option<&InstallationRecord>,
) -> Result<(String, String), GuidanceError> {
    let text = claude.unwrap_or("");
    if let Some(rec) = record
        && has_intact_import(text, &rec.import_block)
    {
        return Ok((text.to_string(), rec.import_block.clone()));
    }
    if !has_import_trace(Some(text)) {
        let import_block = new_import_block(claude);
        return Ok((format!("{text}{import_block}"), import_block));
    }

    let Some((start, closing)) = text
        .find(MARKER)
        .zip(text.find(CLOSING_MARKER))
        .filter(|&(start, closing)| {
            closing >= start
                && occurrences(text, MARKER) == 1
                && occurrences(text, CLOSING_MARKER) == 1
        })
    else {
        return Err(GuidanceError::Message(
            "The import markers are incomplete, duplicated, or out of order. Preserve your edits and reconcile the marked block in CLAUDE.md before running repair."
                .to_string(),
        ));
    };

    let before = &text[..start];
    let after_closing = &text[closing + CLOSING_MARKER.len()..];
    let after = after_closing.strip_prefix('\n').unwrap_or(after_closing);
    if format!("{before}{after}").contains(IMPORT_LINE) {
        return Err(GuidanceError::Message(
            "An additional guidance import exists outside the marked block. Reconcile it in CLAUDE.md before running repair."
                .to_string(),
        ));
    }
    Ok((
        format!("{before}{BASE_BLOCK}{after}"),
        BASE_BLOCK.to_string(),
    ))
}

fn installation_contents(
    body: &str,
    claude: Option<String>,
    import_block: String,
    created_claude_md: bool,
    plugin_root: &Path,
) -> GuidanceContents {
    let record = InstallationRecord {
        version: 1,
        import_block,
        created_claude_md,
        content_hash: digest(body),
        plugin_root: plugin_root.to_string_lossy().to_string(),
    };
    let record_json = format!(
        "{}\n",
        serde_json::to_string_pretty(&record)
            .expect("InstallationRecord serialization is infallible")
    );
    GuidanceContents {
        claude,
        body: Some(body.to_string()),
        record: Some(record_json),
    }
}

fn new_import_block(existing: Option<&str>) -> String {
    match existing {
        None | Some("") => BASE_BLOCK.to_string(),
        Some(text) if text.ends_with('\n') => format!("\n{BASE_BLOCK}"),
        Some(_) => format!("\n\n{BASE_BLOCK}"),
    }
}

fn parse_installation_record(text: &str) -> Result<InstallationRecord, GuidanceError> {
    let invalid = |detail: &dyn std::fmt::Display| {
        GuidanceError::Message(format!(
            "Invalid wycats installation record:\n{detail}\nUse repair to preserve the current files and rebuild the record."
        ))
    };
    let record: InstallationRecord = serde_json::from_str(text).map_err(|err| invalid(&err))?;

    let mut problems = Vec::new();
    if record.version != 1 {
        problems.push("version must be 1");
    }
    if !matches!(
        record.import_block.strip_suffix(BASE_BLOCK),
        Some("" | "\n" | "\n\n")
    ) {
        problems.push("importBlock is not a recognized managed import block");
    }
    if !is_lowercase_sha256(&record.content_hash) {
        problems.push("contentHash must be a lowercase 64-character SHA-256 hex digest");
    }
    if !problems.is_empty() {
        return Err(invalid(&problems.join("\n")));
    }
    Ok(record)
}

fn rendered_guidance(plugin_root: &Path) -> Result<String, GuidanceError> {
    let content = render_persistent_instructions(plugin_root)?;
    if content.trim().is_empty() {
        return Err(GuidanceError::Message(
            "Plugin produced no persistent instructions.".to_string(),
        ));
    }
    Ok(content)
}

fn digest(text: &str) -> String {
    use std::fmt::Write as _;
    let mut out = String::with_capacity(64);
    for byte in Sha256::digest(text.as_bytes()) {
        let _ = write!(out, "{byte:02x}");
    }
    out
}

fn is_lowercase_sha256(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn occurrences(haystack: &str, needle: &str) -> usize {
    if needle.is_empty() {
        return 0;
    }
    haystack.matches(needle).count()
}

fn has_intact_import(claude: &str, import_block: &str) -> bool {
    occurrences(claude, import_block) == 1
        && occurrences(claude, MARKER) == 1
        && occurrences(claude, CLOSING_MARKER) == 1
        && occurrences(claude, IMPORT_LINE) == 1
}

fn has_import_trace(text: Option<&str>) -> bool {
    text.is_some_and(|s| {
        s.contains(MARKER) || s.contains(CLOSING_MARKER) || s.contains(IMPORT_LINE)
    })
}

/// Expose path lookup for `doctor` and tests.
pub fn guidance_record_path(project: &Path) -> PathBuf {
    project
        .join(".claude")
        .join("wycats")
        .join("installation.json")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup_fixture() -> (tempfile::TempDir, PathBuf, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let plugin = dir.path().join("plugin");
        let scripts = plugin.join("scripts");
        let project = dir.path().join("project");
        fs::create_dir_all(&scripts).unwrap();
        fs::create_dir_all(&project).unwrap();
        fs::write(
            scripts.join("persistent-context.json"),
            r##"[["# Building together\n\nFixture guidance.\n"]]"##,
        )
        .unwrap();
        (dir, plugin, project)
    }

    #[test]
    fn base_block_matches_markers_and_import_line() {
        assert_eq!(
            BASE_BLOCK,
            format!("{MARKER}\n{IMPORT_LINE}\n{CLOSING_MARKER}\n")
        );
    }

    #[test]
    fn install_idempotency_edit_protection_repair_and_remove() {
        let (_dir, plugin, project) = setup_fixture();
        let claude_path = project.join("CLAUDE.md");
        let body_path = project.join(".claude/wycats/persistent-instructions.md");
        let record_path = project.join(".claude/wycats/installation.json");
        let original = "# Project instructions\n\nKeep me without trailing newline.";
        fs::write(&claude_path, original).unwrap();

        // Dry run creates nothing.
        run(GuidanceAction::Install, &project, Some(&plugin), true).unwrap();
        assert_eq!(fs::read_to_string(&claude_path).unwrap(), original);
        assert!(!body_path.exists());

        // Install + idempotent re-install.
        run(GuidanceAction::Install, &project, Some(&plugin), false).unwrap();
        let with_import = fs::read_to_string(&claude_path).unwrap();
        assert!(with_import.starts_with(original));
        assert_eq!(occurrences(&with_import, IMPORT_LINE), 1);
        run(GuidanceAction::Install, &project, Some(&plugin), false).unwrap();
        assert_eq!(fs::read_to_string(&claude_path).unwrap(), with_import);

        // Damaged installation record is refused.
        let saved_record = fs::read_to_string(&record_path).unwrap();
        let mut parsed: serde_json::Value = serde_json::from_str(&saved_record).unwrap();
        parsed["importBlock"] = serde_json::Value::String(original.to_string());
        fs::write(&record_path, parsed.to_string()).unwrap();
        let err = run(GuidanceAction::Remove, &project, Some(&plugin), false).unwrap_err();
        assert!(err.to_string().contains("Invalid wycats installation record"));
        assert!(err.to_string().contains("importBlock"));
        fs::write(&record_path, &saved_record).unwrap();

        // Edited prose is refused until repair.
        let body = fs::read_to_string(&body_path).unwrap();
        fs::write(&body_path, format!("{body}Local edit.\n")).unwrap();
        let err = run(GuidanceAction::Install, &project, Some(&plugin), false).unwrap_err();
        assert!(err.to_string().contains("Generated guidance was changed"));

        // Repair saves a recovery copy and restores managed files.
        run(GuidanceAction::Repair, &project, Some(&plugin), false).unwrap();
        let recovery_entries: Vec<_> = fs::read_dir(project.join(".claude/wycats/recovery"))
            .unwrap()
            .collect();
        assert_eq!(recovery_entries.len(), 1);
        assert_eq!(fs::read_to_string(&body_path).unwrap(), body);

        // Remove restores exact original CLAUDE.md and cleans managed files.
        run(GuidanceAction::Remove, &project, Some(&plugin), false).unwrap();
        assert_eq!(fs::read_to_string(&claude_path).unwrap(), original);
        assert!(!body_path.exists());
        assert!(!record_path.exists());
    }

    #[test]
    fn install_from_scratch_and_remove_deletes_created_claude_md() {
        let (_dir, plugin, project) = setup_fixture();
        let claude_path = project.join("CLAUDE.md");

        run(GuidanceAction::Install, &project, Some(&plugin), false).unwrap();
        assert_eq!(fs::read_to_string(&claude_path).unwrap(), BASE_BLOCK);

        run(GuidanceAction::Remove, &project, Some(&plugin), false).unwrap();
        assert!(!claude_path.exists());

        // Removing when nothing is installed succeeds as a no-op.
        run(GuidanceAction::Remove, &project, Some(&plugin), false).unwrap();
    }

    #[test]
    fn repair_reconciles_marked_block_and_refuses_ambiguous_markers() {
        let (_dir, plugin, project) = setup_fixture();
        let claude_path = project.join("CLAUDE.md");

        // Modified body inside intact markers is repaired while keeping user prose.
        fs::write(
            &claude_path,
            format!("# Top\n\n{MARKER}\n@custom.md\n{CLOSING_MARKER}\n\n# Bottom\n"),
        )
        .unwrap();
        run(GuidanceAction::Repair, &project, Some(&plugin), false).unwrap();
        assert_eq!(
            fs::read_to_string(&claude_path).unwrap(),
            format!("# Top\n\n{BASE_BLOCK}\n# Bottom\n")
        );

        // Out-of-order markers are refused.
        fs::write(&claude_path, format!("{CLOSING_MARKER}\n{MARKER}\n")).unwrap();
        let err = run(GuidanceAction::Repair, &project, Some(&plugin), false).unwrap_err();
        assert!(err.to_string().contains("incomplete, duplicated, or out of order"));

        // Additional import outside the marked block is refused across install, remove, and repair.
        fs::write(&claude_path, format!("{IMPORT_LINE}\n{BASE_BLOCK}")).unwrap();
        let err = run(GuidanceAction::Install, &project, Some(&plugin), false).unwrap_err();
        assert!(err.to_string().contains("managed import was changed"));
        let err = run(GuidanceAction::Remove, &project, Some(&plugin), false).unwrap_err();
        assert!(err.to_string().contains("managed import was changed"));
        let err = run(GuidanceAction::Repair, &project, Some(&plugin), false).unwrap_err();
        assert!(err.to_string().contains("outside the marked block"));
    }

    #[test]
    fn refuses_leftover_operation_lock_without_reclaiming() {
        let (_dir, plugin, project) = setup_fixture();
        let lock = project.join(".claude/wycats/operation.lock");
        fs::create_dir_all(lock.parent().unwrap()).unwrap();
        fs::write(&lock, "").unwrap();

        let err = run(GuidanceAction::Install, &project, Some(&plugin), true).unwrap_err();
        assert!(err.to_string().contains("unknown"));
        assert!(err.to_string().contains("operation.lock"));
        assert!(lock.exists());
    }

    #[test]
    fn resumes_interrupted_pending_journal_and_preserves_intervening_edits() {
        let (_dir, plugin, project) = setup_fixture();
        let claude_path = project.join("CLAUDE.md");
        let body_path = project.join(".claude/wycats/persistent-instructions.md");
        let record_path = project.join(".claude/wycats/installation.json");
        let pending_path = project.join(".claude/wycats/pending.json");
        let original = "Original.\n";
        fs::write(&claude_path, original).unwrap();

        run(GuidanceAction::Install, &project, Some(&plugin), false).unwrap();
        let installed = GuidanceContents {
            claude: Some(fs::read_to_string(&claude_path).unwrap()),
            body: Some(fs::read_to_string(&body_path).unwrap()),
            record: Some(fs::read_to_string(&record_path).unwrap()),
        };
        let absent = GuidanceContents {
            claude: Some(original.to_string()),
            body: None,
            record: None,
        };

        // Simulate partial interrupted install with an exited PID.
        fs::write(&claude_path, original).unwrap();
        fs::remove_file(&body_path).unwrap();
        fs::remove_file(&record_path).unwrap();
        let pending = serde_json::json!({
            "version": 1,
            "pid": 999_999_999u32,
            "before": absent,
            "after": installed,
        });
        fs::write(&pending_path, pending.to_string()).unwrap();

        // Dry run refuses pending journal.
        let err = run(GuidanceAction::Install, &project, Some(&plugin), true).unwrap_err();
        assert!(err.to_string().contains("interrupted operation"));

        // Intervening edit aborts recovery safely without deleting pending.json.
        fs::write(&claude_path, "Concurrent user edit.\n").unwrap();
        let err = run(GuidanceAction::Install, &project, Some(&plugin), false).unwrap_err();
        assert!(err.to_string().contains("Changed during an interrupted operation"));
        assert!(pending_path.exists());

        // Restoring original lets recovery finish cleanly.
        fs::write(&claude_path, original).unwrap();
        run(GuidanceAction::Install, &project, Some(&plugin), false).unwrap();
        assert!(!pending_path.exists());
        assert_eq!(
            fs::read_to_string(&claude_path).unwrap(),
            installed.claude.unwrap()
        );
    }

    #[cfg(unix)]
    #[test]
    fn refuses_symlinks_on_managed_paths() {
        let (_dir, plugin, project) = setup_fixture();
        let outside = project.parent().unwrap().join("outside.md");
        fs::write(&outside, "secret").unwrap();
        std::os::unix::fs::symlink(&outside, project.join("CLAUDE.md")).unwrap();

        let err = run(GuidanceAction::Install, &project, Some(&plugin), false).unwrap_err();
        assert!(err.to_string().contains("ordinary file"));
        assert_eq!(fs::read_to_string(&outside).unwrap(), "secret");
    }
}
