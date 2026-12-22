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

pub(super) trait IoResultExt<T> {
    fn at(self, path: &Path) -> Result<T, GuidanceFileError>;
}

impl<T> IoResultExt<T> for std::io::Result<T> {
    fn at(self, path: &Path) -> Result<T, GuidanceFileError> {
        self.map_err(|source| GuidanceFileError::Io {
            path: path.to_path_buf(),
            source,
        })
    }
}

impl<T> IoResultExt<T> for serde_json::Result<T> {
    fn at(self, path: &Path) -> Result<T, GuidanceFileError> {
        self.map_err(|source| GuidanceFileError::Json {
            path: path.to_path_buf(),
            source,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct GuidanceContents {
    pub claude: Option<String>,
    pub body: Option<String>,
    pub record: Option<String>,
}

#[derive(Debug, Clone)]
pub(super) struct GuidancePaths {
    pub root: PathBuf,
    pub directory: PathBuf,
    pub pending: PathBuf,
    pub claude: PathBuf,
    pub body: PathBuf,
    pub record: PathBuf,
}

#[derive(Debug, Clone, Copy)]
pub(super) enum PathKind {
    File,
    Directory,
}

#[derive(Clone, Copy)]
enum ManagedFile {
    Body,
    Claude,
    Record,
}

/// Commit order: write generated prose before the CLAUDE.md import, and the
/// installation record last.
const MANAGED_FILES: [(ManagedFile, &str); 3] = [
    (ManagedFile::Body, "persistent-instructions.md"),
    (ManagedFile::Claude, "CLAUDE.md"),
    (ManagedFile::Record, "installation.json"),
];

impl GuidancePaths {
    pub(super) fn from_root(root: PathBuf) -> Self {
        let directory = root.join(".claude").join("wycats");
        Self {
            claude: root.join("CLAUDE.md"),
            body: directory.join("persistent-instructions.md"),
            record: directory.join("installation.json"),
            pending: directory.join("pending.json"),
            directory,
            root,
        }
    }

    fn file(&self, which: ManagedFile) -> &Path {
        match which {
            ManagedFile::Body => &self.body,
            ManagedFile::Claude => &self.claude,
            ManagedFile::Record => &self.record,
        }
    }
}

impl GuidanceContents {
    fn get(&self, which: ManagedFile) -> Option<&str> {
        match which {
            ManagedFile::Body => self.body.as_deref(),
            ManagedFile::Claude => self.claude.as_deref(),
            ManagedFile::Record => self.record.as_deref(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PendingChange {
    version: u32,
    pid: u32,
    before: GuidanceContents,
    after: GuidanceContents,
}

#[derive(Debug, Serialize, Deserialize)]
struct LockOwner {
    version: u32,
    pid: u32,
}

struct LockGuard {
    path: PathBuf,
    handle: Option<fs::File>,
}

impl Drop for LockGuard {
    fn drop(&mut self) {
        self.handle.take();
        let _ = fs::remove_file(&self.path);
    }
}

/// Own recovery, the subsequent snapshot, and the requested operation together.
/// The journal survives interruption; the separate lock is never reclaimed from
/// a PID check, since another process could acquire it between check and removal.
pub(super) fn with_guidance_operation<T, E, F>(
    paths: &GuidancePaths,
    dry_run: bool,
    run: F,
) -> Result<T, E>
where
    E: From<GuidanceFileError>,
    F: FnOnce() -> Result<T, E>,
{
    let lock_path = paths.directory.join("operation.lock");
    if dry_run {
        if let Some(existing) = read_optional(&lock_path)? {
            return Err(occupied_operation(&lock_path, Some(&existing)).into());
        }
        return run();
    }

    fs::create_dir_all(&paths.directory).at(&paths.directory)?;
    let handle = match open_exclusive(&lock_path) {
        Ok(file) => file,
        Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
            let existing = read_optional(&lock_path).ok().flatten();
            return Err(occupied_operation(&lock_path, existing.as_deref()).into());
        }
        Err(source) => {
            return Err(GuidanceFileError::Io {
                path: lock_path,
                source,
            }
            .into());
        }
    };

    let mut guard = LockGuard {
        path: lock_path,
        handle: Some(handle),
    };
    let owner = LockOwner {
        version: 1,
        pid: std::process::id(),
    };
    let line = format!("{}\n", serde_json::to_string(&owner).at(&guard.path)?);
    if let Some(file) = guard.handle.as_mut() {
        file.write_all(line.as_bytes())
            .and_then(|()| file.flush())
            .at(&guard.path)?;
    }

    let result = run();
    drop(guard);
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

pub(super) fn check_path(path: &Path, kind: PathKind) -> Result<(), GuidanceFileError> {
    let meta = match fs::symlink_metadata(path) {
        Ok(meta) => meta,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(err) => return Err(err).at(path),
    };
    let ft = meta.file_type();
    let (valid, label) = match kind {
        PathKind::Directory => (!ft.is_symlink() && ft.is_dir(), "directory"),
        PathKind::File => (!ft.is_symlink() && ft.is_file(), "file"),
    };
    if !valid {
        return Err(GuidanceFileError::Message(format!(
            "Expected an ordinary {label}: {}",
            path.display()
        )));
    }
    Ok(())
}

fn read_optional(path: &Path) -> Result<Option<String>, GuidanceFileError> {
    check_path(path, PathKind::File)?;
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(err) => Err(err).at(path),
    }
}

pub(super) fn read_contents(paths: &GuidancePaths) -> Result<GuidanceContents, GuidanceFileError> {
    Ok(GuidanceContents {
        claude: read_optional(&paths.claude)?,
        body: read_optional(&paths.body)?,
        record: read_optional(&paths.record)?,
    })
}

pub(super) fn resume_pending_change(
    paths: &GuidancePaths,
    dry_run: bool,
) -> Result<(), GuidanceFileError> {
    let Some(text) = read_optional(&paths.pending)? else {
        return Ok(());
    };
    let pending: PendingChange = serde_json::from_str(&text).at(&paths.pending)?;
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

pub(super) fn commit_change(
    paths: &GuidancePaths,
    before: GuidanceContents,
    after: GuidanceContents,
) -> Result<(), GuidanceFileError> {
    fs::create_dir_all(&paths.directory).at(&paths.directory)?;
    let pending = PendingChange {
        version: 1,
        pid: std::process::id(),
        before,
        after,
    };
    let serialized = format!(
        "{}\n",
        serde_json::to_string_pretty(&pending).at(&paths.pending)?
    );
    write_exclusive(&paths.pending, &serialized)?;
    apply_change(paths, &pending)
}

/// Each file may hold either its `before` or `after` state after an interruption.
/// Verify the entire set before writing so intervening edits are never overwritten.
fn apply_change(paths: &GuidancePaths, pending: &PendingChange) -> Result<(), GuidanceFileError> {
    let current = read_contents(paths)?;
    for (file, _) in MANAGED_FILES {
        let now = current.get(file);
        if now != pending.before.get(file) && now != pending.after.get(file) {
            return Err(GuidanceFileError::Message(format!(
                "Changed during an interrupted operation: {}. Preserve your edits and reconcile them with {} before continuing.",
                paths.file(file).display(),
                paths.pending.display()
            )));
        }
    }

    for (file, _) in MANAGED_FILES {
        let desired = pending.after.get(file);
        if current.get(file) == desired {
            continue;
        }
        match desired {
            None => remove_if_exists(paths.file(file))?,
            Some(text) => replace_file(paths.file(file), text)?,
        }
    }

    remove_if_exists(&paths.pending)
}

pub(super) fn save_recovery_copy(
    paths: &GuidancePaths,
    contents: &GuidanceContents,
) -> Result<PathBuf, GuidanceFileError> {
    let recovery_root = paths.directory.join("recovery");
    check_path(&recovery_root, PathKind::Directory)?;
    let backup = recovery_root.join(Uuid::new_v4().to_string());
    fs::create_dir_all(&backup).at(&backup)?;

    for (file, name) in MANAGED_FILES {
        if let Some(body) = contents.get(file) {
            write_exclusive(&backup.join(name), body)?;
        }
    }
    Ok(backup)
}

fn replace_file(path: &Path, text: &str) -> Result<(), GuidanceFileError> {
    let existing_perms = fs::symlink_metadata(path).ok().map(|m| m.permissions());
    let mut temp_os = path.as_os_str().to_os_string();
    temp_os.push(format!(".{}.tmp", Uuid::new_v4()));
    let temp = PathBuf::from(temp_os);

    let write_result = (|| -> std::io::Result<()> {
        let mut file = OpenOptions::new().write(true).create_new(true).open(&temp)?;
        file.write_all(text.as_bytes())?;
        file.flush()?;
        drop(file);
        if let Some(perms) = existing_perms {
            let _ = fs::set_permissions(&temp, perms);
        }
        fs::rename(&temp, path)
    })();

    if write_result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    write_result.at(path)
}

fn write_exclusive(path: &Path, text: &str) -> Result<(), GuidanceFileError> {
    let mut file = open_exclusive(path).at(path)?;
    file.write_all(text.as_bytes())
        .and_then(|()| file.flush())
        .at(path)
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

fn remove_if_exists(path: &Path) -> Result<(), GuidanceFileError> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(err) => Err(err).at(path),
    }
}

/// Platform-specific process liveness check matching Node's `process.kill(pid, 0)`.
/// Scopes the crate's sole `unsafe` FFI call to this query.
#[cfg(unix)]
#[allow(unsafe_code)]
fn process_is_running(pid: u32) -> bool {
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
fn process_is_running(pid: u32) -> bool {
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
