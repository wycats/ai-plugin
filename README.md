# Building together

Generated from the canonical resources in [wycats/ai-plugin](https://github.com/wycats/ai-plugin) for Antigravity.

Install or update on macOS, Linux, or Windows:

```sh
agy plugin install https://github.com/wycats/ai-plugin/tree/antigravity-plugin
```

Include `/tree/antigravity-plugin` — the bare repository URL points at `main` and is not an installable Antigravity plugin.

Start a new Antigravity conversation to load updated skills, native agents, always-on rules, and hooks (reload Antigravity if `mcp_config.json` changed). This package includes skills, native agents, always-on rules, `hooks.json` (dispatched via `wycats-plugin`), and MCP configuration. See `projection-capabilities.json` for qualified behavior and omissions.

Built from `main` commit `7f23c19`.

This branch is generated; edit canonical resources on `main`. Full guide: https://github.com/wycats/ai-plugin/blob/main/docs/antigravity.md
