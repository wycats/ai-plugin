use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum GuidanceFileError {
    #[error("{0}")]
    Message(String),
    #[error("filesystem error at {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("invalid JSON at {path}: {source}")]
    Json {
        path: PathBuf,
        #[source]
        source: serde_json::Error,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GuidanceContents {
    pub claude: Option<String>,
    pub body: Option<String>,
    pub record: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PendingChange {
    version: u32,
    pid: u32,
    before: GuidanceContents,
    after: GuidanceContents,
}

#[derive(Debug, Deserialize)]
struct LockOwner {
    version: u32,
    pid: u32,
}

#[derive(Debug, Clone)]
pub struct GuidancePaths {
    pub root: PathBuf,
    pub directory: PathBuf,
    pub pending: PathBuf,
    pub claude: PathBuf,
    pub body: PathBuf,
    pub record: PathBuf,
}

#[derive(Debug, Clone, Copy)]
pub enum PathKind {
    File,
    Directory,
}

impl PathKind {
    const fn label(self) -> &'static str {
        match self {
            Self::File => "file",
            Self::Directory => "directory",
        }
    }
}

/// Own recovery, the subsequent snapshot, and the requested operation together.
/// The journal survives interruption; the separate lock is never reclaimed from
/// a PID check, since another process could acquire it between check and removal.
pub fn with_guidance_operation<F>(
    paths: &GuidancePaths,
    dry_run: bool,
    run: F,
) -> Result<(), GuidanceFileError>
where
    F: FnOnce() -> Result<(), GuidanceFileError>,
{
    let lock = paths.directory.join("operation.lock");
    if dry_run {
        if let Some(existing) = read_optional(&lock)? {
            return Err(occupied_operation(&lock, Some(&existing)));
        }
        return run();
    }

    fs::create_dir_all(&paths.directory).map_err(|source| GuidanceFileError::Io {
        path: paths.directory.clone(),
        source,
    })?;

    let mut handle = match open_exclusive(&lock) {
        Ok(file) => file,
        Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
            let existing = read_optional(&lock).ok().flatten();
            return Err(occupied_operation(&lock, existing.as_deref()));
        }
        Err(source) => {
            return Err(GuidanceFileError::Io { path: lock, source });
        }
    };

    let owner_line = format!(
        "{}\n",
        serde_json::json!({ "version": 1, "pid": std::process::id() })
    );
    let write_res = handle
        .write_all(owner_line.as_bytes())
        .and_then(|()| handle.flush())
        .map_err(|source| GuidanceFileError::Io {
            path: lock.clone(),
            source,
        });

    let result = match write_res {
        Ok(()) => run(),
        Err(err) => Err(err),
    };

    drop(handle);
    let _ = fs::remove_file(&lock);
    result
}

fn occupied_operation(lock: &Path, text: Option<&str>) -> GuidanceFileError {
    let owner = text
        .and_then(|s| serde_json::from_str::<LockOwner>(s).ok())
        .filter(|o| o.version == 1 && o.pid > 0);

    let status = match owner {
        Some(o) if process_is_running(o.pid) => format!(
            "Another guidance operation may still be running (PID {}). Retry after it exits.",
            o.pid
        ),
        Some(o) => format!(
            "The guidance operation recorded with PID {} is not running.",
            o.pid
        ),
        None => {
            "The guidance operation's owner is unknown; its lock record is incomplete or unavailable."
                .to_string()
        }
    };

    GuidanceFileError::Message(format!(
        "{status} Lock: {}. After verifying that no guidance operation for this project is running, remove only this lock file and rerun the command. Keep pending.json for interrupted-operation recovery.",
        lock.display()
    ))
}

pub fn check_path(path: &Path, kind: PathKind) -> Result<(), GuidanceFileError> {
    match fs::symlink_metadata(path) {
        Ok(meta) => {
            let ft = meta.file_type();
            let valid = !ft.is_symlink()
                && match kind {
                    PathKind::Directory => ft.is_dir(),
                    PathKind::File => ft.is_file(),
                };
            if !valid {
                return Err(GuidanceFileError::Message(format!(
                    "Expected an ordinary {}: {}",
                    kind.label(),
                    path.display()
                )));
            }
            Ok(())
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(source) => Err(GuidanceFileError::Io {
            path: path.to_path_buf(),
            source,
        }),
    }
}

pub fn read_optional(path: &Path) -> Result<Option<String>, GuidanceFileError> {
    check_path(path, PathKind::File)?;
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(source) => Err(GuidanceFileError::Io {
            path: path.to_path_buf(),
            source,
        }),
    }
}

pub fn read_contents(paths: &GuidancePaths) -> Result<GuidanceContents, GuidanceFileError> {
    Ok(GuidanceContents {
        claude: read_optional(&paths.claude)?,
        body: read_optional(&paths.body)?,
        record: read_optional(&paths.record)?,
    })
}

struct ManagedFile<'a> {
    path: &'a Path,
    current: &'a Option<String>,
    before: &'a Option<String>,
    after: &'a Option<String>,
}

fn apply_change(paths: &GuidancePaths, pending: &PendingChange) -> Result<(), GuidanceFileError> {
    let current = read_contents(paths)?;
    let entries = [
        ManagedFile {
            path: &paths.body,
            current: &current.body,
            before: &pending.before.body,
            after: &pending.after.body,
        },
        ManagedFile {
            path: &paths.claude,
            current: &current.claude,
            before: &pending.before.claude,
            after: &pending.after.claude,
        },
        ManagedFile {
            path: &paths.record,
            current: &current.record,
            before: &pending.before.record,
            after: &pending.after.record,
        },
    ];

    for entry in &entries {
        if entry.current != entry.before && entry.current != entry.after {
            return Err(GuidanceFileError::Message(format!(
                "Changed during an interrupted operation: {}. Preserve your edits and reconcile them with {} before continuing.",
                entry.path.display(),
                paths.pending.display()
            )));
        }
    }

    for entry in &entries {
        if entry.current == entry.after {
            continue;
        }
        match entry.after {
            None => remove_if_exists(entry.path)?,
            Some(desired) => replace_file(entry.path, desired)?,
        }
    }

    remove_if_exists(&paths.pending)?;
    Ok(())
}

pub fn resume_pending_change(
    paths: &GuidancePaths,
    dry_run: bool,
) -> Result<(), GuidanceFileError> {
    let Some(text) = read_optional(&paths.pending)? else {
        return Ok(());
    };
    let pending: PendingChange =
        serde_json::from_str(&text).map_err(|source| GuidanceFileError::Json {
            path: paths.pending.clone(),
            source,
        })?;
    if pending.version != 1 || pending.pid == 0 {
        return Err(GuidanceFileError::Message(format!(
            "Invalid pending guidance journal at {}",
            paths.pending.display()
        )));
    }
    if process_is_running(pending.pid) {
        return Err(GuidanceFileError::Message(format!(
            "Another guidance operation may still be running (PID {}). Retry after it exits. Pending record: {}",
            pending.pid,
            paths.pending.display()
        )));
    }
    if dry_run {
        return Err(GuidanceFileError::Message(format!(
            "An interrupted operation is pending at {}. Rerun without --dry-run to finish it before the requested operation.",
            paths.pending.display()
        )));
    }
    println!(
        "Finishing the interrupted guidance operation recorded at {}",
        paths.pending.display()
    );
    apply_change(paths, &pending)
}

pub fn commit_change(
    paths: &GuidancePaths,
    before: GuidanceContents,
    after: GuidanceContents,
) -> Result<(), GuidanceFileError> {
    fs::create_dir_all(&paths.directory).map_err(|source| GuidanceFileError::Io {
        path: paths.directory.clone(),
        source,
    })?;
    let pending = PendingChange {
        version: 1,
        pid: std::process::id(),
        before,
        after,
    };
    let serialized = format!(
        "{}\n",
        serde_json::to_string_pretty(&pending).map_err(|source| GuidanceFileError::Json {
            path: paths.pending.clone(),
            source,
        })?
    );
    let mut file = open_exclusive(&paths.pending).map_err(|source| GuidanceFileError::Io {
        path: paths.pending.clone(),
        source,
    })?;
    file.write_all(serialized.as_bytes())
        .and_then(|()| file.flush())
        .map_err(|source| GuidanceFileError::Io {
            path: paths.pending.clone(),
            source,
        })?;
    drop(file);
    apply_change(paths, &pending)
}

pub fn save_recovery_copy(
    paths: &GuidancePaths,
    contents: &GuidanceContents,
) -> Result<PathBuf, GuidanceFileError> {
    let recovery_root = paths.directory.join("recovery");
    check_path(&recovery_root, PathKind::Directory)?;
    let backup = recovery_root.join(Uuid::new_v4().to_string());
    fs::create_dir_all(&backup).map_err(|source| GuidanceFileError::Io {
        path: backup.clone(),
        source,
    })?;

    let items: [(&str, &Option<String>); 3] = [
        ("persistent-instructions.md", &contents.body),
        ("CLAUDE.md", &contents.claude),
        ("installation.json", &contents.record),
    ];
    for (name, text) in items {
        if let Some(body) = text {
            let dest = backup.join(name);
            let mut file = open_exclusive(&dest).map_err(|source| GuidanceFileError::Io {
                path: dest.clone(),
                source,
            })?;
            file.write_all(body.as_bytes())
                .map_err(|source| GuidanceFileError::Io { path: dest, source })?;
        }
    }
    Ok(backup)
}

fn replace_file(path: &Path, text: &str) -> Result<(), GuidanceFileError> {
    let existing_perms = fs::symlink_metadata(path).ok().map(|m| m.permissions());
    let temp = PathBuf::from(format!("{}.{}.tmp", path.display(), Uuid::new_v4()));

    let write_result = (|| -> std::io::Result<()> {
        let mut file = OpenOptions::new().write(true).create_new(true).open(&temp)?;
        file.write_all(text.as_bytes())?;
        file.flush()?;
        drop(file);
        if let Some(perms) = existing_perms {
            let _ = fs::set_permissions(&temp, perms);
        }
        fs::rename(&temp, path)?;
        Ok(())
    })();

    if write_result.is_err() {
        let _ = fs::remove_file(&temp);
    }

    write_result.map_err(|source| GuidanceFileError::Io {
        path: path.to_path_buf(),
        source,
    })
}

fn remove_if_exists(path: &Path) -> Result<(), GuidanceFileError> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(source) => Err(GuidanceFileError::Io {
            path: path.to_path_buf(),
            source,
        }),
    }
}

fn open_exclusive(path: &Path) -> std::io::Result<fs::File> {
    let mut opts = OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    opts.open(path)
}

#[cfg(unix)]
#[allow(unsafe_code)]
pub fn process_is_running(pid: u32) -> bool {
    let Ok(pid_t) = libc::pid_t::try_from(pid) else {
        return false;
    };
    if pid_t <= 0 {
        return false;
    }
    // SAFETY: `kill(pid, 0)` performs an existence/permission check without sending a signal.
    let rc = unsafe { libc::kill(pid_t, 0) };
    if rc == 0 {
        return true;
    }
    std::io::Error::last_os_error().raw_os_error() != Some(libc::ESRCH)
}

#[cfg(windows)]
#[allow(unsafe_code)]
pub fn process_is_running(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, STILL_ACTIVE};
    use windows_sys::Win32::System::Threading::{
        GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    if pid == 0 {
        return false;
    }
    // SAFETY: Standard Win32 handle open/query/close with no borrowed memory.
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return false;
        }
        let mut exit_code: u32 = 0;
        let ok = GetExitCodeProcess(handle, &mut exit_code);
        CloseHandle(handle);
        ok != 0 && exit_code == STILL_ACTIVE as u32
    }
}
