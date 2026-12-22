pub mod publish_guard;
pub mod shell;

use serde_json::{Value, json};
use thiserror::Error;

/// Host runtime detected from the incoming hook JSON payload.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Host {
    Antigravity,
    ClaudeCode,
    VsCode,
    Unknown,
}

/// Canonical tool categories across supported hosts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CanonicalTool {
    Terminal,
    Edit,
    Read,
    Search,
    Web,
    Agent,
    Other,
}

/// Normalized policy decision returned by a `PreToolUse` check.
///
/// `ForceAsk` and `Ask` remain distinct so hosts that differentiate cacheable
/// vs. uncacheable confirmation (such as Antigravity's `force_ask`) can honor
/// the caller's exact intent, while hosts with only `ask` degrade cleanly.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PolicyDecision {
    Deny(String),
    Ask(String),
    ForceAsk(String),
}

/// Parsed `PreToolUse` event normalized across Antigravity, Claude Code, and VS Code.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PreToolUseEvent {
    pub host: Host,
    pub event_name: String,
    pub raw_tool: String,
    pub tool: CanonicalTool,
    pub command: Option<String>,
}

#[derive(Debug, Error)]
pub enum HookError {
    #[error("failed to read hook stdin: {0}")]
    ReadStdin(#[from] std::io::Error),
    #[error("failed to parse hook JSON payload: {0}")]
    InvalidJson(#[from] serde_json::Error),
}

/// Normalize a host-specific tool name into a canonical category.
pub fn normalize_tool_name(raw: &str) -> CanonicalTool {
    match raw {
        "run_command" | "run_in_terminal" | "Bash" => CanonicalTool::Terminal,
        "write_to_file"
        | "replace_file_content"
        | "multi_replace_file_content"
        | "replace_string_in_file"
        | "multi_replace_string_in_file"
        | "create_file"
        | "Edit"
        | "Write"
        | "MultiEdit" => CanonicalTool::Edit,
        "view_file" | "read_file" | "Read" => CanonicalTool::Read,
        "grep_search" | "find_by_name" | "list_dir" | "semantic_search" | "file_search"
        | "Grep" | "Glob" => CanonicalTool::Search,
        "fetch_webpage" | "WebFetch" | "WebSearch" | "read_url_content" | "search_web" => {
            CanonicalTool::Web
        }
        "invoke_subagent" | "runSubagent" | "Agent" => CanonicalTool::Agent,
        _ => CanonicalTool::Other,
    }
}

/// Detect the originating host and extract normalized `PreToolUse` fields.
pub fn parse_pre_tool_use(raw: &Value) -> PreToolUseEvent {
    let is_antigravity = raw.get("toolCall").is_some() || raw.get("hookEventName").is_some();

    if is_antigravity {
        let tool_call = raw.get("toolCall");
        let raw_tool = tool_call
            .and_then(|tc| tc.get("name"))
            .and_then(Value::as_str)
            .unwrap_or("unknown")
            .to_string();
        let args = tool_call.and_then(|tc| tc.get("args"));
        let command = extract_command(args);
        let event_name = raw
            .get("hookEventName")
            .and_then(Value::as_str)
            .unwrap_or("PreToolUse")
            .to_string();

        return PreToolUseEvent {
            host: Host::Antigravity,
            event_name,
            tool: normalize_tool_name(&raw_tool),
            raw_tool,
            command,
        };
    }

    let raw_tool = raw
        .get("tool_name")
        .and_then(Value::as_str)
        .unwrap_or("unknown")
        .to_string();
    let host = if raw.get("permission_mode").is_some() {
        Host::ClaudeCode
    } else if raw.get("timestamp").is_some() {
        Host::VsCode
    } else if raw_tool == "Bash" {
        Host::ClaudeCode
    } else if raw_tool == "run_in_terminal" {
        Host::VsCode
    } else {
        Host::Unknown
    };
    let event_name = raw
        .get("hook_event_name")
        .and_then(Value::as_str)
        .unwrap_or("PreToolUse")
        .to_string();
    let command = extract_command(raw.get("tool_input"));

    PreToolUseEvent {
        host,
        event_name,
        tool: normalize_tool_name(&raw_tool),
        raw_tool,
        command,
    }
}

fn extract_command(input: Option<&Value>) -> Option<String> {
    let obj = input?.as_object()?;
    for key in ["CommandLine", "command", "cmd"] {
        if let Some(s) = obj.get(key).and_then(Value::as_str) {
            return Some(s.to_string());
        }
    }
    None
}

/// Format a `PreToolUse` decision (or abstention) into the exact stdout payload
/// required by the originating host.
///
/// Never emits `allow` on abstention so host permission rules remain intact.
pub fn format_pre_tool_use_output(host: Host, decision: Option<&PolicyDecision>) -> String {
    match host {
        Host::Antigravity => match decision {
            None => "{}".to_string(),
            Some(PolicyDecision::Deny(reason)) => {
                json!({ "decision": "deny", "reason": reason }).to_string()
            }
            Some(PolicyDecision::Ask(reason)) => {
                json!({ "decision": "ask", "reason": reason }).to_string()
            }
            Some(PolicyDecision::ForceAsk(reason)) => {
                json!({ "decision": "force_ask", "reason": reason }).to_string()
            }
        },
        Host::ClaudeCode | Host::VsCode | Host::Unknown => match decision {
            None => String::new(),
            Some(PolicyDecision::Deny(reason)) => json!({
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason": reason,
                }
            })
            .to_string(),
            Some(PolicyDecision::Ask(reason) | PolicyDecision::ForceAsk(reason)) => json!({
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "ask",
                    "permissionDecisionReason": reason,
                }
            })
            .to_string(),
        },
    }
}

/// Evaluate a raw JSON `PreToolUse` payload through `publish_guard` and return
/// the exact stdout bytes to write.
pub fn run_publish_guard_json(input: &str) -> Result<String, HookError> {
    if input.trim().is_empty() {
        return Ok(String::new());
    }
    let raw: Value = serde_json::from_str(input)?;
    let event = parse_pre_tool_use(&raw);
    let decision = if event.tool == CanonicalTool::Terminal {
        event
            .command
            .as_deref()
            .and_then(publish_guard::check_command)
    } else {
        None
    };
    Ok(format_pre_tool_use_output(event.host, decision.as_ref()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn antigravity_emits_strict_force_ask_protojson() {
        let payload = json!({
            "hookEventName": "PreToolUse",
            "toolCall": {
                "id": "call_1",
                "name": "run_command",
                "args": { "CommandLine": "npm publish --access public" }
            }
        })
        .to_string();

        let out = run_publish_guard_json(&payload).unwrap();
        let parsed: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(parsed["decision"], "force_ask");
        assert!(parsed.get("hookSpecificOutput").is_none());
        assert!(
            parsed["reason"]
                .as_str()
                .unwrap()
                .contains("npm publish")
        );
    }

    #[test]
    fn antigravity_abstain_emits_empty_json_object() {
        let payload = json!({
            "hookEventName": "PreToolUse",
            "toolCall": {
                "id": "call_2",
                "name": "run_command",
                "args": { "CommandLine": "npm view @wycats/pkg version" }
            }
        })
        .to_string();

        let out = run_publish_guard_json(&payload).unwrap();
        assert_eq!(out, "{}");
    }

    #[test]
    fn claude_code_emits_hook_specific_ask_and_empty_on_abstain() {
        let publish_payload = json!({
            "hook_event_name": "PreToolUse",
            "permission_mode": "default",
            "tool_name": "Bash",
            "tool_input": { "command": "cargo publish" }
        })
        .to_string();

        let out = run_publish_guard_json(&publish_payload).unwrap();
        let parsed: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(
            parsed["hookSpecificOutput"]["hookEventName"],
            "PreToolUse"
        );
        assert_eq!(parsed["hookSpecificOutput"]["permissionDecision"], "ask");

        let safe_payload = json!({
            "hook_event_name": "PreToolUse",
            "permission_mode": "default",
            "tool_name": "Bash",
            "tool_input": { "command": "cargo publish --dry-run" }
        })
        .to_string();

        assert_eq!(run_publish_guard_json(&safe_payload).unwrap(), "");
    }

    #[test]
    fn vscode_emits_hook_specific_ask() {
        let payload = json!({
            "hook_event_name": "PreToolUse",
            "timestamp": "2026-12-21T00:00:00Z",
            "tool_name": "run_in_terminal",
            "tool_input": { "command": "pnpm publish" }
        })
        .to_string();

        let out = run_publish_guard_json(&payload).unwrap();
        let parsed: Value = serde_json::from_str(&out).unwrap();
        assert_eq!(parsed["hookSpecificOutput"]["permissionDecision"], "ask");
    }

    #[test]
    fn non_terminal_tool_abstains() {
        let payload = json!({
            "hookEventName": "PreToolUse",
            "toolCall": {
                "id": "call_3",
                "name": "view_file",
                "args": { "AbsolutePath": "/tmp/publish.sh" }
            }
        })
        .to_string();

        assert_eq!(run_publish_guard_json(&payload).unwrap(), "{}");
    }

    #[test]
    fn distinct_ask_and_force_ask_on_antigravity() {
        let ask = format_pre_tool_use_output(
            Host::Antigravity,
            Some(&PolicyDecision::Ask("confirm".into())),
        );
        let force_ask = format_pre_tool_use_output(
            Host::Antigravity,
            Some(&PolicyDecision::ForceAsk("confirm".into())),
        );
        assert_eq!(serde_json::from_str::<Value>(&ask).unwrap()["decision"], "ask");
        assert_eq!(
            serde_json::from_str::<Value>(&force_ask).unwrap()["decision"],
            "force_ask"
        );
    }
}
