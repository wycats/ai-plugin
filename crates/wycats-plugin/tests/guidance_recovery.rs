use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde_json::{Value, json};
use tempfile::TempDir;

fn bin() -> &'static str {
    env!("CARGO_BIN_EXE_wycats-plugin")
}

struct Fixture {
    _tmp: TempDir,
    plugin: PathBuf,
    project: PathBuf,
    directory: PathBuf,
    claude: PathBuf,
    body: PathBuf,
    record: PathBuf,
    pending: PathBuf,
    lock: PathBuf,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct Snapshot {
    claude: Option<String>,
    body: Option<String>,
    record: Option<String>,
}

impl Snapshot {
    fn to_json(&self) -> Value {
        json!({
            "claude": self.claude,
            "body": self.body,
            "record": self.record,
        })
    }
}

impl Fixture {
    fn new() -> Self {
        let tmp = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(tmp.path()).unwrap();
        let plugin = root.join("plugin");
        let scripts = plugin.join("scripts");
        let project = root.join("project");
        fs::create_dir_all(&scripts).unwrap();
        fs::create_dir_all(&project).unwrap();
        fs::write(
            scripts.join("persistent-context.json"),
            r#"[["Fixture guidance.\n"]]"#,
        )
        .unwrap();

        let directory = project.join(".claude").join("wycats");
        let claude = project.join("CLAUDE.md");
        let body = directory.join("persistent-instructions.md");
        let record = directory.join("installation.json");
        let pending = directory.join("pending.json");
        let lock = directory.join("operation.lock");

        fs::write(&claude, "Project instructions.\n").unwrap();

        Self {
            _tmp: tmp,
            plugin,
            project,
            directory,
            claude,
            body,
            record,
            pending,
            lock,
        }
    }

    fn run(&self, action: &str, extra: &[&str]) -> (i32, String) {
        let output = Command::new(bin())
            .args([
                "claude-guidance",
                action,
                "--project",
                self.project.to_str().unwrap(),
                "--plugin-root",
                self.plugin.to_str().unwrap(),
            ])
            .args(extra)
            .output()
            .expect("failed to execute wycats-plugin");
        let combined = format!(
            "{}{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
        (output.status.code().unwrap_or(-1), combined)
    }

    fn snapshot(&self) -> Snapshot {
        Snapshot {
            claude: read_optional(&self.claude),
            body: read_optional(&self.body),
            record: read_optional(&self.record),
        }
    }

    fn restore(&self, snapshot: &Snapshot) {
        write_optional(&self.claude, snapshot.claude.as_deref());
        write_optional(&self.body, snapshot.body.as_deref());
        write_optional(&self.record, snapshot.record.as_deref());
    }

    fn exited_pid() -> u32 {
        let mut child = Command::new(bin())
            .arg("--version")
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let pid = child.id();
        let _ = child.wait();
        pid
    }
}

fn read_optional(path: &Path) -> Option<String> {
    match fs::read_to_string(path) {
        Ok(text) => Some(text),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => None,
        Err(err) => panic!("unexpected read error at {}: {err}", path.display()),
    }
}

fn write_optional(path: &Path, content: Option<&str>) {
    match content {
        Some(text) => {
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent).unwrap();
            }
            fs::write(path, text).unwrap();
        }
        None => {
            let _ = fs::remove_file(path);
        }
    }
}

#[test]
fn live_lock_blocks_concurrent_operations_and_preserves_journal() {
    let f = Fixture::new();
    let absent = f.snapshot();
    let (code, out) = f.run("install", &[]);
    assert_eq!(code, 0, "{out}");
    let installed = f.snapshot();

    f.restore(&absent);
    let journal = json!({
        "version": 1,
        "pid": Fixture::exited_pid(),
        "before": absent.to_json(),
        "after": installed.to_json(),
    })
    .to_string();
    fs::write(&f.pending, &journal).unwrap();

    // Simulate a live owner holding operation.lock.
    let live_lock = json!({ "version": 1, "pid": std::process::id() }).to_string();
    fs::write(&f.lock, &live_lock).unwrap();

    for (action, extra) in [
        ("install", &[][..]),
        ("remove", &[][..]),
        ("repair", &[][..]),
        ("install", &["--dry-run"][..]),
    ] {
        let (code, out) = f.run(action, extra);
        assert_eq!(code, 1, "expected lock refusal for {action}: {out}");
        assert!(
            out.to_lowercase().contains("still be running"),
            "unexpected output for {action}: {out}"
        );
        assert_eq!(f.snapshot(), absent);
        assert_eq!(fs::read_to_string(&f.pending).unwrap(), journal);
        assert_eq!(fs::read_to_string(&f.lock).unwrap(), live_lock);
        assert!(!f.directory.join("recovery").exists());
    }
}

#[test]
fn interrupted_owner_requires_explicit_unlock_before_journal_recovery() {
    let f = Fixture::new();
    let absent = f.snapshot();
    let (code, out) = f.run("install", &[]);
    assert_eq!(code, 0, "{out}");
    let installed = f.snapshot();

    // Simulate a crash after writing body + pending.json while still holding operation.lock.
    let partial = Snapshot {
        claude: absent.claude.clone(),
        body: installed.body.clone(),
        record: None,
    };
    f.restore(&partial);
    let dead_pid = Fixture::exited_pid();
    let journal = json!({
        "version": 1,
        "pid": dead_pid,
        "before": absent.to_json(),
        "after": installed.to_json(),
    })
    .to_string();
    fs::write(&f.pending, &journal).unwrap();
    fs::write(
        &f.lock,
        json!({ "version": 1, "pid": dead_pid }).to_string(),
    )
    .unwrap();

    let (code, out) = f.run("install", &[]);
    assert_eq!(code, 1, "{out}");
    assert!(
        out.contains("exited") || out.contains("not running"),
        "expected dead-owner message: {out}"
    );
    assert!(out.contains("operation.lock"), "{out}");
    assert_eq!(f.snapshot(), partial);
    assert_eq!(fs::read_to_string(&f.pending).unwrap(), journal);

    // After explicit operator unlock, recovery completes the interrupted install.
    fs::remove_file(&f.lock).unwrap();
    let (code, out) = f.run("install", &[]);
    assert_eq!(code, 0, "{out}");
    assert_eq!(f.snapshot(), installed);
    assert!(!f.pending.exists());
    assert!(!f.lock.exists());
}

#[test]
fn recovery_preserves_intervening_edits_and_releases_lock_on_failure() {
    let f = Fixture::new();
    let absent = f.snapshot();
    let (code, out) = f.run("install", &[]);
    assert_eq!(code, 0, "{out}");
    let installed = f.snapshot();

    f.restore(&absent);
    let journal = json!({
        "version": 1,
        "pid": Fixture::exited_pid(),
        "before": absent.to_json(),
        "after": installed.to_json(),
    })
    .to_string();
    fs::write(&f.pending, &journal).unwrap();

    let edited = "An intervening project edit.\n";
    fs::write(&f.claude, edited).unwrap();

    let (code, out) = f.run("install", &[]);
    assert_eq!(code, 1, "{out}");
    assert!(out.contains("Changed during an interrupted operation"), "{out}");
    assert_eq!(
        f.snapshot(),
        Snapshot {
            claude: Some(edited.to_string()),
            body: None,
            record: None,
        }
    );
    assert_eq!(fs::read_to_string(&f.pending).unwrap(), journal);
    assert!(!f.lock.exists(), "ordinary failure must release operation.lock");

    // Once reconciled back to the pre-crash state, recovery completes cleanly.
    f.restore(&absent);
    let (code, out) = f.run("install", &[]);
    assert_eq!(code, 0, "{out}");
    assert_eq!(f.snapshot(), installed);
    assert!(!f.pending.exists());
    assert!(!f.lock.exists());
}

#[test]
fn dry_run_creates_no_state_and_refuses_unknown_leftover_lock() {
    let f = Fixture::new();
    let absent = f.snapshot();
    let (code, out) = f.run("install", &["--dry-run"]);
    assert_eq!(code, 0, "{out}");
    let entries: Vec<_> = fs::read_dir(&f.project)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(entries, vec!["CLAUDE.md"]);

    fs::create_dir_all(&f.directory).unwrap();
    fs::write(&f.lock, "").unwrap();
    let (code, out) = f.run("install", &["--dry-run"]);
    assert_eq!(code, 1, "{out}");
    assert!(
        out.to_lowercase().contains("unknown") || out.to_lowercase().contains("cannot determine"),
        "expected unknown lock refusal: {out}"
    );
    assert_eq!(fs::read_to_string(&f.lock).unwrap(), "");
    assert_eq!(f.snapshot(), absent);
}

#[test]
fn journal_recovery_replays_every_partial_boundary_in_both_directions() {
    let f = Fixture::new();
    let absent = f.snapshot();
    let (code, out) = f.run("install", &[]);
    assert_eq!(code, 0, "{out}");
    let installed = f.snapshot();
    let dead_pid = Fixture::exited_pid();

    for (action, before, after) in [
        ("install", &absent, &installed),
        ("remove", &installed, &absent),
    ] {
        for completed in 0..=3 {
            let partial = Snapshot {
                body: if completed >= 1 {
                    after.body.clone()
                } else {
                    before.body.clone()
                },
                claude: if completed >= 2 {
                    after.claude.clone()
                } else {
                    before.claude.clone()
                },
                record: if completed >= 3 {
                    after.record.clone()
                } else {
                    before.record.clone()
                },
            };
            f.restore(&partial);
            fs::create_dir_all(&f.directory).unwrap();
            fs::write(
                &f.pending,
                json!({
                    "version": 1,
                    "pid": dead_pid,
                    "before": before.to_json(),
                    "after": after.to_json(),
                })
                .to_string(),
            )
            .unwrap();

            let (code, out) = f.run(action, &["--dry-run"]);
            assert_eq!(code, 1, "{out}");
            assert!(out.contains("interrupted operation"), "{out}");

            let (code, out) = f.run(action, &[]);
            assert_eq!(code, 0, "action={action} completed={completed}: {out}");
            assert_eq!(&f.snapshot(), after);
            assert!(!f.pending.exists());
            assert!(!f.lock.exists());
        }
    }
}
