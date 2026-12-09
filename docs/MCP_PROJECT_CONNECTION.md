# Project-connected Scimem MCP

## One shared local memory engine

The Chrome extension, dashboard, terminal CLI, and MCP coding-client connections use the same SQLite file at `~/.scimem/memory.sqlite` (or `SCIMEM_HOME/memory.sqlite`). Scimem stores the complete content already captured in the browser, with searchable chunks and original source URLs. There is no separate memory database for OpenCode, Codex or Claude.

Each AI coding client first pairs to the **running** Scimem server using an agent-specific, one-use code issued from the dashboard. Pairing allows the tool connection, but **does not** grant access to any project data.

After pairing, each coding client must connect to an existing Scimem project. Server-enforced scope, stored at `~/.scimem/mcp-active-projects/<client>.json`, is verified on every memory read or write. Switching the active project replaces that client's selection. Disconnecting revokes project access immediately; closing the terminal alone does not revoke the explicitly selected project.

## Three steps to use it

1. Install the Scimem runtime from its release tarball using `npm install -g /path/to/scimem-0.3.0.tgz`, then run `scimem start`. The public npm name has not yet been published.
2. Open http://127.0.0.1:4318/, generate an **MCP code** for your selected agent, and run `scimem connect opencode`, `scimem connect codex` or `scimem connect claude`. Enter the code when prompted. Restart the agent. On OpenCode 2.x, this setup also installs a **native** `/scimem` command and a context bridge plugin under its own global plugin directory; no unrelated plugins or agent settings are replaced.
3. Connect to the desired saved dataset from your coding client.

For **OpenCode 2.x**:

```text
/scimem connect arkeye
/scimem status
/scimem disconnect
```

The native TUI handler runs the local Scimem session command and shows a brief toast. It does **not** insert a verbose Markdown prompt into the conversation. While connected, the OpenCode server plugin can retrieve concise saved evidence before model dispatch, injecting it into the *selected coding model's system context* without creating another user message or making a second model request.

For **Codex, Claude Code, and generic MCP clients**, ask the agent to call `scimem_connect({project:"arkeye"})`, `scimem_connection_status({})`, and `scimem_disconnect({})`. The Scimem installer places a short discoverable skill for Codex/Claude to help the model choose the MCP tools when the current task benefits from saved memory. The host model and its tool selection policies ultimately decide whether a tool is called; generic MCP cannot guarantee an automatic call on every request.

For any paired client, the shell fallback is:

```bash
scimem session connect arkeye --client opencode
scimem session status --client opencode
scimem session disconnect --client opencode
```

A shell action that connects to a project still requires the server to be running and that client's pairing credential to be valid.

## Tool security and behavior

- `scimem_projects`: list dataset **names** for discovery only, including while disconnected; no saved source content is returned.
- `scimem_connect`: choose an **existing** project. Never silently create a project or infer one from the working directory.
- `scimem_connection_status`: show the active client/project binding or the disconnected state.
- `scimem_disconnect`: remove that client's project scope. The local data is retained; only access is revoked.
- `scimem_search`, `scimem_get_context`, `scimem_answer_saved`, `scimem_source_read`, `scimem_capture`, `scimem_capture_workspace`, and `scimem_trace`: run only when connected and only in the selected project. If a model specifies a different `project`, the tool returns an authorization error.
- `scimem_search_all`, `scimem_source_copy`: disabled in scoped coding-client mode. Switch projects explicitly or use the owner-authorized dashboard for broader library operations.
- Optional remote NVIDIA/Groq/OpenRouter calls are **disabled** in project-connected MCP mode. The coding client's selected AI model performs answer synthesis using Scimem's cited local evidence.
- No source text or cross-project database statistics are returned by `scimem_status` while disconnected.
- When the local HTTP bridge stops or the agent pairing credential is invalid, all MCP tool calls fail independently of any persisted project binding.

**Important security boundary:** this is an authenticated local-process bridge, not a multi-tenant cloud service. Other local processes running as the same OS user can access that user's database files according to normal filesystem permissions. To share memory across computers, add an authenticated, encrypted synchronization service; the local MCP plugin alone cannot provide cross-device data replication.

## Agent portability and limitations

The native OpenCode TUI plugin enables a silent, one-line `/scimem` command for OpenCode 2.x. Other coding clients do not necessarily expose equivalent native command extensions. Use MCP tool invocation, a supported skill, or the Scimem CLI fallback in those clients.

Saved browser captures remain the authority. Search and answer responses include source IDs, original URLs, and enough original excerpts for the selected coding model to cite without inventing project facts. Scimem never reads the entire current coding-agent chat automatically; capture new durable decisions using `scimem_capture`.

## Regression checklist

- Fresh client is paired but disconnected: searches and source reads are denied.
- Connect to `arkeye`: retrieve its saved Hitodama evidence using the native model; sources cite their original URLs.
- Specify `opencv` while connected to `arkeye`: access denied, no cross-project details.
- Disconnect: existing model/tool sessions immediately lose access; the source data stays intact.
- Connect Codex independently to `opencv`: it does not change OpenCode's `arkeye` scope.
- Stop the local Scimem server: connected tools refuse to execute. Start again to restore paired access.
- Verify the dashboard and extension capture to the same SQLite database from which the MCP retrieves.

### Every-question OpenCode preflight (fresh saved source retrieval)

Once a coding client is paired and connected to a dataset, the installed OpenCode server plugin intercepts **each newly admitted user question**, makes an authenticated internal **`scimem_get_context` MCP tool call** on the selected dataset, and inserts only the cited result into that question's system context. This occurs before the selected coding model generates the answer; no separate Groq/OpenRouter answer model is invoked. The plugin does not rewrite the visible user input or expand an MCP slash prompt. Tool continuations reuse only this question's results; a new question triggers a new search of SQLite, including any sources captured since project connection.

The preflight is an **internal MCP tool call** made by the plugin, so it need not appear as a separate rendered tool message in the OpenCode transcript. An agent can still explicitly invoke `scimem_search`, `scimem_source_read` and the other listed MCP tools, which the host displays according to its own UI. On a disconnected dataset, the plugin receives no source content. With an active dataset but no matching evidence it injects a no-evidence warning, rather than allowing an old project excerpt to masquerade as relevant context.

To verify on your computer:
```bash
scimem session status --client opencode
printf 'who is rajnikanth based on our project' | scimem session recall --stdin --client opencode
opencode plugin list
opencode mcp list
```
The recall command should return `toolCalled: scimem_get_context`, `grounding.status: evidence_available`, a source ID, an original URL and a cited passage. The project name should be your connected dataset, not the coding workspace folder. If a question has no captured support, the returned status is `no_relevant_evidence`.

The browser extension's **Sources → Search saved project evidence** uses an authenticated, local `/api/v1/search` endpoint and the same title-aware SQLite search engine. It tolerates minor misspellings of exact named sources without searching other datasets. The extension's **Ask memory** can use the saved Groq query-planning key and configured answer providers when you enable AI, while OpenCode continues using its **own selected model** for answer synthesis.
