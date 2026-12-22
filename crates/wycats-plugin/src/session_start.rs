use std::fs;
use std::path::{Path, PathBuf};

use serde::Deserialize;
use serde_json::json;
use thiserror::Error;

pub const SESSION_START_BUDGET_BYTES: usize = 48_000;

#[derive(Debug, Error)]
pub enum SessionStartError {
    #[error("could not resolve plugin root (pass --plugin-root or set PLUGIN_ROOT / CLAUDE_PLUGIN_ROOT): {0}")]
    MissingPluginRoot(String),
    #[error("failed to read persistent context payload at {path}: {source}")]
    ReadPayload {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("invalid persistent context payload at {path}: {source}")]
    InvalidPayload {
        path: PathBuf,
        #[source]
        source: serde_json::Error,
    },
    #[error(
        "Persistent plugin context exceeds 48 KB ({actual} bytes); review its size and delivery budget."
    )]
    BudgetExceeded { actual: usize },
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
enum DocumentPart {
    Literal(String),
    PackageLink {
        #[serde(rename = "packagePath")]
        package_path: String,
    },
}

/// Resolve the plugin root directory from an explicit CLI flag, `PLUGIN_ROOT`,
/// `CLAUDE_PLUGIN_ROOT`, or the current working directory.
pub fn resolve_plugin_root(explicit: Option<&Path>) -> Result<PathBuf, SessionStartError> {
    let raw = if let Some(path) = explicit {
        path.to_path_buf()
    } else if let Some(env_path) = std::env::var_os("PLUGIN_ROOT")
        .filter(|v| !v.is_empty())
        .or_else(|| std::env::var_os("CLAUDE_PLUGIN_ROOT").filter(|v| !v.is_empty()))
    {
        PathBuf::from(env_path)
    } else {
        std::env::current_dir().map_err(|e| SessionStartError::MissingPluginRoot(e.to_string()))?
    };

    canonicalize_clean(&raw)
        .map_err(|e| SessionStartError::MissingPluginRoot(format!("{}: {e}", raw.display())))
}

/// Canonicalize a path and strip Windows extended-length `\\?\` prefix so
/// rendered Markdown paths stay portable and clean.
pub fn canonicalize_clean(path: &Path) -> std::io::Result<PathBuf> {
    let canonical = fs::canonicalize(path)?;
    #[cfg(windows)]
    if let Some(s) = canonical.to_str() {
        if let Some(stripped) = s.strip_prefix(r"\\?\UNC\") {
            return Ok(PathBuf::from(format!(r"\\{stripped}")));
        }
        if let Some(stripped) = s.strip_prefix(r"\\?\") {
            return Ok(PathBuf::from(stripped));
        }
    }
    Ok(canonical)
}

/// Render all persistent instructions from `<plugin_root>/scripts/persistent-context.json`,
/// resolving every `{ packagePath }` against the canonical plugin root with `/` separators.
pub fn render_persistent_instructions(plugin_root: &Path) -> Result<String, SessionStartError> {
    let root = canonicalize_clean(plugin_root).map_err(|e| {
        SessionStartError::MissingPluginRoot(format!("{}: {e}", plugin_root.display()))
    })?;
    let payload_path = root.join("scripts").join("persistent-context.json");
    let raw = fs::read_to_string(&payload_path).map_err(|source| SessionStartError::ReadPayload {
        path: payload_path.clone(),
        source,
    })?;
    let documents: Vec<Vec<DocumentPart>> =
        serde_json::from_str(&raw).map_err(|source| SessionStartError::InvalidPayload {
            path: payload_path,
            source,
        })?;

    let mut rendered_docs = Vec::with_capacity(documents.len());
    for doc in documents {
        let mut buf = String::new();
        for part in doc {
            match part {
                DocumentPart::Literal(text) => buf.push_str(&text),
                DocumentPart::PackageLink { package_path } => {
                    let joined = root.join(&package_path);
                    let normalized = normalize_lexical(&joined);
                    buf.push_str(&normalized.to_string_lossy().replace('\\', "/"));
                }
            }
        }
        rendered_docs.push(buf);
    }

    Ok(rendered_docs.join("\n\n"))
}

/// Render persistent instructions, check the 48 KB SessionStart hook budget,
/// and return the serialized JSON stdout envelope.
pub fn run_session_start(plugin_root: &Path) -> Result<String, SessionStartError> {
    let additional_context = render_persistent_instructions(plugin_root)?;
    let byte_len = additional_context.len();
    if byte_len > SESSION_START_BUDGET_BYTES {
        return Err(SessionStartError::BudgetExceeded { actual: byte_len });
    }
    Ok(json!({
        "hookSpecificOutput": {
            "hookEventName": "SessionStart",
            "additionalContext": additional_context,
        }
    })
    .to_string())
}

fn normalize_lexical(path: &Path) -> PathBuf {
    use std::path::Component;
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_documents_and_preserves_special_path_characters() {
        let dir = tempfile::tempdir().unwrap();
        let scripts = dir.path().join("scripts");
        fs::create_dir_all(&scripts).unwrap();
        let payload = json!([
            ["# First\nRead [this](<", { "packagePath": "references/topic #1%.md" }, ">)."],
            ["# Second\nKeep going."]
        ]);
        fs::write(
            scripts.join("persistent-context.json"),
            serde_json::to_string(&payload).unwrap(),
        )
        .unwrap();

        let rendered = render_persistent_instructions(dir.path()).unwrap();
        let expected_root = canonicalize_clean(dir.path())
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/");
        assert_eq!(
            rendered,
            format!(
                "# First\nRead [this](<{expected_root}/references/topic #1%.md>).\n\n# Second\nKeep going."
            )
        );
    }

    #[test]
    fn enforces_48kb_budget_on_session_start_envelope() {
        let dir = tempfile::tempdir().unwrap();
        let scripts = dir.path().join("scripts");
        fs::create_dir_all(&scripts).unwrap();
        let large = "Instruction. ".repeat(5000);
        fs::write(
            scripts.join("persistent-context.json"),
            serde_json::to_string(&json!([[large]])).unwrap(),
        )
        .unwrap();

        // Raw rendering preserves complete prose.
        assert_eq!(
            render_persistent_instructions(dir.path()).unwrap(),
            large
        );
        // Hook envelope rejects payloads exceeding 48 KB.
        let err = run_session_start(dir.path()).unwrap_err();
        assert!(err.to_string().contains("exceeds 48 KB"));
    }
}
