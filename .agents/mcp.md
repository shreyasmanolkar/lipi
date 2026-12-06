# MCP setup

Lipi’s project-scoped Codex MCP servers are defined in [`.codex/config.toml`](../.codex/config.toml). Open Lipi as a trusted project in a new Codex session to load them.

| Server | Use | Local setup |
| --- | --- | --- |
| Context7 | Look up current library documentation, such as CodeMirror APIs | Provide `CONTEXT7_API_KEY` through the environment that launches Codex |
| Playwright | Inspect applicable browser surfaces with synthetic content | Make Node.js and `npx` available. The first launch may download the MCP package |

Check server registration with `codex mcp list`. To confirm connectivity, run a library documentation lookup and a synthetic browser check in the new session. Keep credentials out of repository files. Use an Obsidian test vault and real devices for the host checks described in the [development workflow](workflows/development.md).
