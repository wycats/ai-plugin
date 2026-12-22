use std::env;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

use thiserror::Error;

const UPDATER_NAME: &str = if cfg!(windows) {
    "wycats-plugin-update.exe"
} else {
    "wycats-plugin-update"
};

#[derive(Debug, Error)]
pub enum SelfUpdateError {
    #[error("failed to execute {path}: {source}")]
    Spawn {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error(
        "No `wycats-plugin-update` updater binary found alongside this executable or on PATH.\nInstall via the release installer (install.sh / install.ps1) to enable managed self-updates, or update via `cargo install` if installed from source."
    )]
    UpdaterNotFound,
}

/// Locate the companion `wycats-plugin-update` binary installed by `dist`'s
/// `install-updater = true` option, checking next to the current executable
/// first and then `PATH`.
pub fn find_updater() -> Option<PathBuf> {
    if let Ok(exe) = env::current_exe()
        && let Some(dir) = exe.parent()
    {
        let sibling = dir.join(UPDATER_NAME);
        if is_executable_file(&sibling) {
            return Some(sibling);
        }
    }

    let path_var = env::var_os("PATH")?;
    for dir in env::split_paths(&path_var) {
        if dir.as_os_str().is_empty() {
            continue;
        }
        let candidate = dir.join(UPDATER_NAME);
        if is_executable_file(&candidate) {
            return Some(candidate);
        }
    }
    None
}

fn is_executable_file(path: &Path) -> bool {
    let Ok(meta) = std::fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        meta.permissions().mode() & 0o111 != 0
    }
    #[cfg(not(unix))]
    {
        true
    }
}

pub fn run() -> Result<ExitCode, SelfUpdateError> {
    let updater = find_updater().ok_or(SelfUpdateError::UpdaterNotFound)?;
    let status = Command::new(&updater)
        .status()
        .map_err(|source| SelfUpdateError::Spawn {
            path: updater,
            source,
        })?;
    if status.success() {
        Ok(ExitCode::SUCCESS)
    } else {
        let code = status
            .code()
            .and_then(|c| u8::try_from(c).ok())
            .unwrap_or(1);
        Ok(ExitCode::from(code))
    }
}
