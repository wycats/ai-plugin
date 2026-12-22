use std::env;
use std::path::{Path, PathBuf};

use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DoctorReport {
    pub version: &'static str,
    pub executable: Option<String>,
    pub executable_dir_on_path: bool,
    pub updater_available: bool,
    pub updater_path: Option<String>,
    pub antigravity_plugin_dir: Option<HostPluginStatus>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostPluginStatus {
    pub path: String,
    pub exists: bool,
    pub has_hooks_json: bool,
}

pub fn collect_report() -> DoctorReport {
    let exe = env::current_exe().ok();
    let exe_dir = exe.as_ref().and_then(|p| p.parent().map(Path::to_path_buf));
    let executable_dir_on_path = exe_dir.as_deref().is_some_and(dir_is_on_path);

    let updater = crate::self_update::find_updater();
    let updater_available = updater.is_some();

    let antigravity_plugin_dir = home_dir().map(|home| {
        let dir = home
            .join(".gemini")
            .join("config")
            .join("plugins")
            .join("wycats");
        HostPluginStatus {
            exists: dir.is_dir(),
            has_hooks_json: dir.join("hooks.json").is_file(),
            path: dir.to_string_lossy().to_string(),
        }
    });

    let mut warnings = Vec::new();
    if !executable_dir_on_path {
        if let Some(dir) = &exe_dir {
            warnings.push(format!(
                "{} is not on PATH; GUI hosts (Antigravity, VS Code, Codex Desktop, Claude Code) may not find `wycats-plugin` when spawning hooks.",
                dir.display()
            ));
        } else {
            warnings.push(
                "Could not determine current executable directory to verify PATH visibility."
                    .to_string(),
            );
        }
    }

    DoctorReport {
        version: env!("CARGO_PKG_VERSION"),
        executable: exe.map(|p| p.to_string_lossy().to_string()),
        executable_dir_on_path,
        updater_available,
        updater_path: updater.map(|p| p.to_string_lossy().to_string()),
        antigravity_plugin_dir,
        warnings,
    }
}

pub fn run(as_json: bool) -> Result<(), serde_json::Error> {
    let report = collect_report();
    if as_json {
        println!("{}", serde_json::to_string_pretty(&report)?);
        return Ok(());
    }

    println!("wycats-plugin {}", report.version);
    if let Some(exe) = &report.executable {
        println!("  executable:     {exe}");
    }
    println!(
        "  on PATH:        {}",
        if report.executable_dir_on_path {
            "yes"
        } else {
            "no"
        }
    );
    println!(
        "  self-updater:   {}",
        report
            .updater_path
            .as_deref()
            .unwrap_or("not installed (local or cargo build)")
    );
    if let Some(agy) = &report.antigravity_plugin_dir {
        println!(
            "  antigravity:    {} ({})",
            if agy.exists { "installed" } else { "not found" },
            agy.path
        );
    }
    for warning in &report.warnings {
        println!("  warning:        {warning}");
    }
    Ok(())
}

fn dir_is_on_path(target: &Path) -> bool {
    let Some(path_var) = env::var_os("PATH") else {
        return false;
    };
    let canonical_target = std::fs::canonicalize(target).unwrap_or_else(|_| target.to_path_buf());
    env::split_paths(&path_var).any(|entry| {
        if entry == target {
            return true;
        }
        std::fs::canonicalize(&entry).is_ok_and(|c| c == canonical_target)
    })
}

fn home_dir() -> Option<PathBuf> {
    env::var_os("HOME")
        .or_else(|| env::var_os("USERPROFILE"))
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collects_valid_json_report() {
        let report = collect_report();
        assert_eq!(report.version, env!("CARGO_PKG_VERSION"));
        let serialized = serde_json::to_string(&report).unwrap();
        assert!(serialized.contains("executableDirOnPath"));
    }
}
