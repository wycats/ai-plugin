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
    GuidanceContents, GuidanceFileError, GuidancePaths, PathKind, check_path, commit_change,
    read_contents, resume_pending_change, save_recovery_copy, with_guidance_operation,
};

const MARKER: &str = "<!-- wycats:persistent-instructions -->";
const CLOSING_MARKER: &str = "<!-- /wycats:persistent-instructions -->";
const IMPORT_LINE: &str = "@.claude/wycats/persistent-instructions.md";

fn base_block() -> String {
    format!("{MARKER}\n{IMPORT_LINE}\n{CLOSING_MARKER}\n")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GuidanceAction {
    Install,
    Remove,
    Repair,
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

struct ProjectInstallation {
    paths: GuidancePaths,
    contents: GuidanceContents,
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
        let installation = ProjectInstallation {
            paths: paths.clone(),
            contents: read_contents(&paths)?,
        };
        let outcome = match action {
            GuidanceAction::Install => install_guidance(&installation, &resolved_plugin_root, dry_run),
            GuidanceAction::Remove => remove_guidance(&installation, dry_run),
            GuidanceAction::Repair => repair_guidance(&installation, &resolved_plugin_root, dry_run),
        };
        outcome.map_err(|err| match err {
            GuidanceError::Files(file_err) => file_err,
            other => GuidanceFileError::Message(other.to_string()),
        })
    })?;

    Ok(())
}

fn install_guidance(
    project: &ProjectInstallation,
    plugin_root: &Path,
    dry_run: bool,
) -> Result<(), GuidanceError> {
    let record = assert_managed_contents(project)?;
    let content = rendered_guidance(plugin_root)?;
    let import_block = record
        .as_ref()
        .map(|r| r.import_block.clone())
        .unwrap_or_else(|| new_import_block(project.contents.claude.as_deref()));
    let claude = if record.is_some() {
        project.contents.claude.clone()
    } else {
        Some(format!(
            "{}{}",
            project.contents.claude.as_deref().unwrap_or(""),
            import_block
        ))
    };
    let created_claude_md = record
        .as_ref()
        .map(|r| r.created_claude_md)
        .unwrap_or(project.contents.claude.is_none());
    let after = installation_contents(
        &content,
        claude,
        import_block,
        created_claude_md,
        plugin_root,
    );

    report_destinations(&project.paths, if dry_run { "Would install" } else { "Installing" });
    if dry_run {
        return Ok(());
    }
    commit_change(&project.paths, project.contents.clone(), after)?;
    report_installed();
    Ok(())
}

fn remove_guidance(project: &ProjectInstallation, dry_run: bool) -> Result<(), GuidanceError> {
    let Some(record) = assert_managed_contents(project)? else {
        println!("No wycats guidance installed in {}", project.paths.root.display());
        return Ok(());
    };
    let remaining = project
        .contents
        .claude
        .as_deref()
        .unwrap_or("")
        .replacen(&record.import_block, "", 1);
    let after = GuidanceContents {
        claude: if record.created_claude_md && remaining.is_empty() {
            None
        } else {
            Some(remaining)
        },
        body: None,
        record: None,
    };

    report_destinations(&project.paths, if dry_run { "Would remove" } else { "Removing" });
    if dry_run {
        return Ok(());
    }
    commit_change(&project.paths, project.contents.clone(), after)?;
    Ok(())
}

fn repair_guidance(
    project: &ProjectInstallation,
    plugin_root: &Path,
    dry_run: bool,
) -> Result<(), GuidanceError> {
    let record = recoverable_record(project.contents.record.as_deref());
    let (repaired_claude, import_block) =
        repaired_import(project.contents.claude.as_deref(), record.as_ref())?;
    let content = rendered_guidance(plugin_root)?;
    let created_claude_md = record
        .as_ref()
        .map(|r| r.created_claude_md)
        .unwrap_or(project.contents.claude.is_none());
    let after = installation_contents(
        &content,
        Some(repaired_claude),
        import_block,
        created_claude_md,
        plugin_root,
    );

    report_destinations(&project.paths, if dry_run { "Would repair" } else { "Repairing" });
    println!("Save the current managed files in .claude/wycats/recovery/ before refreshing the installation.");
    if dry_run {
        return Ok(());
    }
    let backup = save_recovery_copy(&project.paths, &project.contents)?;
    println!("Recovery copy: {}", backup.display());
    commit_change(&project.paths, project.contents.clone(), after)?;
    report_installed();
    Ok(())
}

fn project_paths(project: &Path) -> Result<GuidancePaths, GuidanceError> {
    let root = canonicalize_clean(project).map_err(|source| GuidanceFileError::Io {
        path: project.to_path_buf(),
        source,
    })?;
    let meta = fs::symlink_metadata(&root).map_err(|source| GuidanceFileError::Io {
        path: root.clone(),
        source,
    })?;
    if !meta.is_dir() {
        return Err(GuidanceError::Message(format!(
            "Project is not a directory: {}",
            root.display()
        )));
    }

    let claude_dir = root.join(".claude");
    let directory = claude_dir.join("wycats");
    check_path(&claude_dir, PathKind::Directory)?;
    check_path(&directory, PathKind::Directory)?;

    Ok(GuidancePaths {
        claude: root.join("CLAUDE.md"),
        body: directory.join("persistent-instructions.md"),
        record: directory.join("installation.json"),
        pending: directory.join("pending.json"),
        directory,
        root,
    })
}

fn assert_managed_contents(
    project: &ProjectInstallation,
) -> Result<Option<InstallationRecord>, GuidanceError> {
    let contents = &project.contents;
    let Some(saved) = contents.record.as_deref() else {
        if contents.body.is_some() || has_import_trace(contents.claude.as_deref()) {
            return Err(GuidanceError::Message(format!(
                "Existing guidance has no installation record at {}. Use repair to preserve a recovery copy and establish a new installation.",
                project.paths.record.display()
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
            project.paths.body.display()
        )));
    }
    if contents.claude.as_deref().is_none_or(|claude| {
        occurrences(claude, &record.import_block) != 1
            || occurrences(claude, MARKER) != 1
            || occurrences(claude, CLOSING_MARKER) != 1
    }) {
        return Err(GuidanceError::Message(format!(
            "The managed import was changed or removed in {}. Use repair to preserve a recovery copy and restore an unambiguous marked import.",
            project.paths.claude.display()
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
        && occurrences(text, &rec.import_block) == 1
        && occurrences(text, MARKER) == 1
        && occurrences(text, CLOSING_MARKER) == 1
    {
        return Ok((text.to_string(), rec.import_block.clone()));
    }
    if !has_import_trace(Some(text)) {
        let import_block = new_import_block(claude);
        return Ok((format!("{text}{import_block}"), import_block));
    }

    let start = text.find(MARKER);
    let closing = text.find(CLOSING_MARKER);
    let (Some(start), Some(closing)) = (start, closing) else {
        return Err(GuidanceError::Message(
            "The import markers are incomplete, duplicated, or out of order. Preserve your edits and reconcile the marked block in CLAUDE.md before running repair."
                .to_string(),
        ));
    };
    if occurrences(text, MARKER) != 1 || occurrences(text, CLOSING_MARKER) != 1 || closing < start {
        return Err(GuidanceError::Message(
            "The import markers are incomplete, duplicated, or out of order. Preserve your edits and reconcile the marked block in CLAUDE.md before running repair."
                .to_string(),
        ));
    }

    let mut end = closing + CLOSING_MARKER.len();
    if text.as_bytes().get(end) == Some(&b'\n') {
        end += 1;
    }
    let outside = format!("{}{}", &text[..start], &text[end..]);
    if outside.contains(IMPORT_LINE) {
        return Err(GuidanceError::Message(
            "An additional guidance import exists outside the marked block. Reconcile it in CLAUDE.md before running repair."
                .to_string(),
        ));
    }
    let block = base_block();
    Ok((
        format!("{}{}{}", &text[..start], block, &text[end..]),
        block,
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
        serde_json::to_string_pretty(&record).expect("InstallationRecord serialization is infallible")
    );
    GuidanceContents {
        claude,
        body: Some(body.to_string()),
        record: Some(record_json),
    }
}

fn new_import_block(existing: Option<&str>) -> String {
    let block = base_block();
    match existing {
        None | Some("") => block,
        Some(text) if text.ends_with('\n') => format!("\n{block}"),
        Some(_) => format!("\n\n{block}"),
    }
}

fn parse_installation_record(text: &str) -> Result<InstallationRecord, GuidanceError> {
    let record: InstallationRecord = serde_json::from_str(text).map_err(|err| {
        GuidanceError::Message(format!(
            "Invalid wycats installation record:\n{err}\nUse repair to preserve the current files and rebuild the record."
        ))
    })?;

    let block = base_block();
    let valid_blocks = [block.as_str(), &format!("\n{block}"), &format!("\n\n{block}")];
    let mut problems = Vec::new();
    if record.version != 1 {
        problems.push("version must be 1");
    }
    if !valid_blocks.contains(&record.import_block.as_str()) {
        problems.push("importBlock is not a recognized managed import block");
    }
    if !is_lowercase_sha256(&record.content_hash) {
        problems.push("contentHash must be a lowercase 64-character SHA-256 hex digest");
    }
    if !problems.is_empty() {
        return Err(GuidanceError::Message(format!(
            "Invalid wycats installation record:\n{}\nUse repair to preserve the current files and rebuild the record.",
            problems.join("\n")
        )));
    }
    Ok(record)
}

fn recoverable_record(text: Option<&str>) -> Option<InstallationRecord> {
    text.and_then(|s| parse_installation_record(s).ok())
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
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    let bytes = hasher.finalize();
    let mut out = String::with_capacity(64);
    for b in bytes {
        use std::fmt::Write;
        let _ = write!(&mut out, "{b:02x}");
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

fn has_import_trace(text: Option<&str>) -> bool {
    text.is_some_and(|s| {
        s.contains(MARKER) || s.contains(CLOSING_MARKER) || s.contains(IMPORT_LINE)
    })
}

fn report_destinations(paths: &GuidancePaths, verb: &str) {
    println!(
        "{verb} guidance in {}\nImport: {}\nGenerated prose: {}",
        paths.root.display(),
        paths.claude.display(),
        paths.body.display()
    );
}

fn report_installed() {
    println!(
        "Restart or resume Claude to load the updated instructions. Rerun install after plugin updates; run remove before uninstalling the plugin."
    );
}

/// Expose path lookup for `doctor` and tests.
pub fn guidance_record_path(project: &Path) -> PathBuf {
    project.join(".claude").join("wycats").join("installation.json")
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
