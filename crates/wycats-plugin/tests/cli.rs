use std::fs;
use std::io::Write;
use std::process::{Command, Stdio};

use serde_json::{Value, json};

fn bin() -> &'static str {
    env!("CARGO_BIN_EXE_wycats-plugin")
}

fn run_hook_stdin(payload: &str) -> (i32, String, String) {
    let mut child = Command::new(bin())
        .args(["hook", "publish-guard"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("failed to spawn wycats-plugin");

    child
        .stdin
        .as_mut()
        .unwrap()
        .write_all(payload.as_bytes())
        .unwrap();

    let output = child.wait_with_output().unwrap();
    (
        output.status.code().unwrap_or(-1),
        String::from_utf8(output.stdout).unwrap(),
        String::from_utf8(output.stderr).unwrap(),
    )
}

#[test]
fn cli_publish_guard_antigravity_force_ask_and_abstain() {
    let publish = json!({
        "hookEventName": "PreToolUse",
        "conversationId": "conv-1",
        "toolCall": {
            "id": "call-1",
            "name": "run_command",
            "args": { "CommandLine": "pnpm test && npm publish --access public" }
        }
    })
    .to_string();

    let (code, stdout, stderr) = run_hook_stdin(&publish);
    assert_eq!(code, 0, "stderr: {stderr}");
    let parsed: Value = serde_json::from_str(&stdout).unwrap();
    assert_eq!(parsed["decision"], "force_ask");
    assert!(parsed.get("hookSpecificOutput").is_none());

    let safe = json!({
        "hookEventName": "PreToolUse",
        "toolCall": {
            "id": "call-2",
            "name": "run_command",
            "args": { "CommandLine": "npm publish --dry-run && npm view @wycats/pkg version" }
        }
    })
    .to_string();

    let (code, stdout, stderr) = run_hook_stdin(&safe);
    assert_eq!(code, 0, "stderr: {stderr}");
    assert_eq!(stdout, "{}");
}

#[test]
fn cli_publish_guard_claude_and_vscode_envelopes() {
    for (tool_name, marker_key, marker_val) in [
        ("Bash", "permission_mode", "default"),
        ("run_in_terminal", "timestamp", "2026-12-21T00:00:00Z"),
    ] {
        let publish = json!({
            "hook_event_name": "PreToolUse",
            marker_key: marker_val,
            "tool_name": tool_name,
            "tool_input": { "command": "gh release create v1.0.0 --generate-notes" }
        })
        .to_string();

        let (code, stdout, stderr) = run_hook_stdin(&publish);
        assert_eq!(code, 0, "stderr: {stderr}");
        let parsed: Value = serde_json::from_str(&stdout).unwrap();
        assert_eq!(parsed["hookSpecificOutput"]["hookEventName"], "PreToolUse");
        assert_eq!(parsed["hookSpecificOutput"]["permissionDecision"], "ask");

        let draft = json!({
            "hook_event_name": "PreToolUse",
            marker_key: marker_val,
            "tool_name": tool_name,
            "tool_input": { "command": "gh release create v1.0.0 --draft" }
        })
        .to_string();

        let (code, stdout, stderr) = run_hook_stdin(&draft);
        assert_eq!(code, 0, "stderr: {stderr}");
        assert_eq!(stdout, "");
    }
}

#[test]
fn cli_session_start_resolves_relocated_plugin_root_with_spaces() {
    let dir = tempfile::tempdir().unwrap();
    let plugin = dir.path().join("installed plugin (relocated)");
    let scripts = plugin.join("scripts");
    fs::create_dir_all(&scripts).unwrap();
    fs::write(
        scripts.join("persistent-context.json"),
        json!([[
            "Read [guide](<",
            { "packagePath": "skills/release #1%/SKILL.md" },
            ">)."
        ]])
        .to_string(),
    )
    .unwrap();

    let output = Command::new(bin())
        .arg("session-start")
        .env("PLUGIN_ROOT", &plugin)
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let parsed: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(parsed["hookSpecificOutput"]["hookEventName"], "SessionStart");
    let ctx = parsed["hookSpecificOutput"]["additionalContext"]
        .as_str()
        .unwrap();
    assert!(ctx.contains("installed plugin (relocated)/skills/release #1%/SKILL.md"));
}

#[test]
fn cli_claude_guidance_roundtrip() {
    let dir = tempfile::tempdir().unwrap();
    let plugin = dir.path().join("plugin");
    let project = dir.path().join("user project");
    fs::create_dir_all(plugin.join("scripts")).unwrap();
    fs::create_dir_all(&project).unwrap();
    fs::write(
        plugin.join("scripts/persistent-context.json"),
        json!([["# Persistent guidance\n\nBody.\n"]]).to_string(),
    )
    .unwrap();
    fs::write(project.join("CLAUDE.md"), "# Existing\n").unwrap();

    let status = Command::new(bin())
        .args([
            "claude-guidance",
            "install",
            "--project",
            project.to_str().unwrap(),
            "--plugin-root",
            plugin.to_str().unwrap(),
        ])
        .status()
        .unwrap();
    assert!(status.success());
    assert!(project.join(".claude/wycats/persistent-instructions.md").is_file());

    let status = Command::new(bin())
        .args([
            "claude-guidance",
            "remove",
            "--project",
            project.to_str().unwrap(),
            "--plugin-root",
            plugin.to_str().unwrap(),
        ])
        .status()
        .unwrap();
    assert!(status.success());
    assert_eq!(
        fs::read_to_string(project.join("CLAUDE.md")).unwrap(),
        "# Existing\n"
    );
    assert!(!project.join(".claude/wycats/persistent-instructions.md").exists());
}

#[test]
fn cli_doctor_emits_json() {
    let output = Command::new(bin())
        .args(["doctor", "--json"])
        .output()
        .unwrap();
    assert!(output.status.success());
    let parsed: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(parsed["version"], env!("CARGO_PKG_VERSION"));
    assert!(parsed["executable"].as_str().is_some());
}

#[test]
fn cli_doctor_warns_when_not_on_path() {
    let output = Command::new(bin())
        .args(["doctor", "--json"])
        .env("PATH", "")
        .output()
        .unwrap();
    assert!(output.status.success());
    let parsed: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(parsed["executableDirOnPath"], false);
    assert!(!parsed["warnings"].as_array().unwrap().is_empty());
}

#[test]
fn cli_publish_guard_handles_empty_and_malformed_stdin() {
    let (code, stdout, stderr) = run_hook_stdin("   \n");
    assert_eq!(code, 0, "stderr: {stderr}");
    assert_eq!(stdout, "");

    let (code, stdout, stderr) = run_hook_stdin("{not valid json");
    assert_ne!(code, 0);
    assert_eq!(stdout, "");
    assert!(!stderr.trim().is_empty());
}

#[test]
fn cli_session_start_env_fallback_and_errors() {
    let dir = tempfile::tempdir().unwrap();
    let plugin = dir.path().join("plugin");
    fs::create_dir_all(plugin.join("scripts")).unwrap();
    fs::write(
        plugin.join("scripts/persistent-context.json"),
        json!([["# Guidance"]]).to_string(),
    )
    .unwrap();

    // Empty PLUGIN_ROOT must fall through to CLAUDE_PLUGIN_ROOT.
    let output = Command::new(bin())
        .arg("session-start")
        .env("PLUGIN_ROOT", "")
        .env("CLAUDE_PLUGIN_ROOT", &plugin)
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "stderr: {}",
        String::from_utf8_lossy(&output.stderr)
    );

    // Missing payload exits non-zero with empty stdout.
    let empty_dir = tempfile::tempdir().unwrap();
    let output = Command::new(bin())
        .args(["session-start", "--plugin-root"])
        .arg(empty_dir.path())
        .output()
        .unwrap();
    assert!(!output.status.success());
    assert!(output.stdout.is_empty());
    assert!(!output.stderr.is_empty());

    // Payload over 48 KB exits non-zero with empty stdout.
    let oversized_dir = tempfile::tempdir().unwrap();
    fs::create_dir_all(oversized_dir.path().join("scripts")).unwrap();
    fs::write(
        oversized_dir.path().join("scripts/persistent-context.json"),
        json!([["x".repeat(49_000)]]).to_string(),
    )
    .unwrap();
    let output = Command::new(bin())
        .args(["session-start", "--plugin-root"])
        .arg(oversized_dir.path())
        .output()
        .unwrap();
    assert!(!output.status.success());
    assert!(output.stdout.is_empty());
    assert!(String::from_utf8_lossy(&output.stderr).contains("48 KB"));
}

#[test]
fn cli_self_update_reports_missing_updater() {
    let output = Command::new(bin())
        .arg("self-update")
        .env("PATH", "")
        .output()
        .unwrap();
    assert!(!output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("wycats-plugin-update"));
}
