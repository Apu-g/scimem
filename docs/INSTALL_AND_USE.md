# Install and use Scimem

This guide replaces the old MCP ZIP installation process. **Scimem includes the CLI, localhost bridge, SQLite store and MCP server in one npm runtime package.** The only separate distribution is the Chrome extension ZIP.

## Start the runtime

Install Node.js 26+. Until Scimem is published to npm, use the `scimem-0.3.0.tgz` archive produced by `pnpm local:build`:

```bash
npm install --global /path/to/scimem-0.3.0.tgz
scimem start
```

Open `http://127.0.0.1:4318/`. The dashboard should be available for both extension capture and MCP authentication. Later, after the public package is published, `npm install --global scimem` can replace the tarball command.

## Capture a page

Download `scimem-extension.zip` from the dashboard. Extract the archive, load its folder using Chrome Developer mode → Load unpacked, and paste an **extension pairing code** generated in the dashboard. Choose a project, grant the website-specific permission and capture a complete readable page or selection.

The extension stores readable text, original URL, metadata and searchable chunks through the running local bridge. A saved duplicate reports the existing source ID. Check it under the dashboard's project library.

## Connect an AI agent

In the dashboard choose **Connect AI agent**, select your agent and click **Generate MCP connection code**. The code is distinct from the extension code, bound to the selected client and valid for five minutes.

Run exactly one of:

```bash
scimem connect opencode
scimem connect codex
scimem connect claude
```

When prompted, paste the code you generated **for that agent**. Scimem stores the credential privately in `~/.scimem/mcp-credentials/` (or under `SCIMEM_HOME`) and registers the MCP with that agent. Restart the agent. A tool call requires a **running** local Scimem server. Shut down the server and the MCP tools will refuse requests.

For another compatible agent, generate a code for a custom agent ID, run `scimem pair my-agent` and register the stdio command `scimem mcp --client my-agent` in that agent's own MCP configuration.

## Use the same memory in CLI and AI agents

```bash
cd /path/to/my-project
scimem init my-project
scimem capture docs/notes.md
scimem search "decision"
scimem ask "What did we decide?"
scimem trace
scimem tools
scimem doctor
```

In an AI agent, use `scimem_get_context` or `scimem_answer_saved` for a cited answer and `scimem_capture` to save new knowledge. All clients access the same project-scoped SQLite database. A separately installed cloud service is not involved.

For model grounding, duplicate handling, capture limitations and optional embedding providers see [Capture to answer](CAPTURE_TO_ANSWER.md). For every MCP tool and extension points see [MCP tools](MCP_TOOLS.md). For detailed first-install commands and troubleshooting see [npm and client setup](NPM_AND_CLIENT_SETUP.md).

## Security and constraints

Scimem's bridge listens on loopback only. One-use extension and MCP codes are separate, persisted credentials are not the raw pairing code, and MCP access is checked against the running bridge before each tool operation. Credentials are stored with user-only filesystem permissions. New pairing can replace a client's old token. Always treat captured web content as untrusted evidence and avoid capturing secrets.

The extension cannot capture older chat messages that a website has not rendered, nor promise infinite storage. Scimem is limited by disk capacity and imposes a 500,000-character limit per source. Current installation is local-only, not synchronized across computers.
