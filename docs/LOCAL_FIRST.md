# SCIMEM Local — browser capture + MCP memory

SCIMEM is a local-first project memory system with two user-facing components:

1. **SCIMEM Browser Extension** — captures the rendered content of a page after an explicit user action, extracts readable article/conversation text and metadata, and saves the original URL and content.
2. **SCIMEM MCP Server** — gives MCP-compatible coding agents project-aware tools, resources and prompts. It can also capture a safe snapshot of the current workspace and save coding-session summaries.

Both clients share one SQLite database. The installable `scimem` npm runtime includes the terminal CLI, MCP server, dashboard and local loopback HTTP bridge. The bridge must be running for MCP access, and each agent is paired using its own one-time code from the dashboard. No separate MCP-only ZIP is needed.

## Architecture

```text
Chrome / Chromium extension                         MCP-compatible coding agent
  active tab + explicit Capture                      stdio MCP tools / prompts
       |                                                        |
       | optional host permission                               | process workspace
       | per active HTTP(S) site                                | and agent-supplied summaries
       v                                                        v
  Local HTTP bridge (127.0.0.1:4318)                    MCP server process
       |                                                        |
       +---------------------------+----------------------------+
                                   |
                                   v
                         Shared LocalStore (SQLite WAL)
                          | projects / sources / URLs
                          | metadata / full text / chunks
                          | Title+body Porter FTS5 search / citations
                                   |
                                   v
                        Project-aware context compiler
```

### Capture lifecycle

- The extension requests permission only for the active website after the user presses Capture. It extracts the rendered page DOM, title, canonical URL, description, author, publication time, site name and language.
- The local scraper parses the bounded HTML snapshot with Cheerio. It removes navigation, buttons, scripts and other page chrome; preserves headings, paragraphs, lists, code blocks, tables and links; and has dedicated extractors for Wikipedia, ChatGPT, Claude and Gemini.
- The local engine stores readable text, the original URL, metadata, source identity and FTS5 chunks. Re-capturing identical content preserves alternate source URLs instead of silently discarding provenance.
- MCP reads the same SQLite database directly. `scimem_capture_workspace` snapshots selected text files, but excludes common secrets, keys, databases, binaries, dependencies and generated folders. `scimem_capture` stores agent-supplied summaries and decisions.
- `scimem_get_context` compiles ranked, verbatim passages with source IDs and URLs. The search index includes titles and body text, Porter stemming, decision-word expansion, title weighting and source diversity. Agents can retrieve full source text with `scimem_source_read`.
- `scimem_search_all` is an explicit cross-project search; normal searches remain bound to the current workspace.
- The `ask_memory` MCP prompt asks the host agent to expand the query, inspect multiple passages and synthesize with the model already selected in OpenCode. SCIMEM does not make a second LLM answer request.
- The extension exposes the compressed context as a draggable Markdown file, plus Copy and Download actions for other AI platforms.

## MCP surface

Tools are all prefixed with `scimem_`:

| Tool | Purpose |
| --- | --- |
| `scimem_projects` | List local projects |
| `scimem_project_init` | Bind current workspace once using `.scimem/project.json` |
| `scimem_capture` | Save a note, decision or coding-session summary |
| `scimem_capture_workspace` | Capture a bounded, secret-filtered workspace snapshot |
| `scimem_search` | Search title/body evidence and source URLs with ranked passages |
| `scimem_search_all` | Explicit cross-project search with project provenance |
| `scimem_get_context` | Compile a citation-backed context pack |
| `scimem_source_read` | Read full saved source text |
| `scimem_trace` | List sources, URLs and metadata |
| `scimem_status` | Show local database counts |

Prompts: `ask_memory`, `study`, `before_coding`, `save_session`, `research_synthesis`, `correlate_projects`. OpenCode exposes `/scimem:ask_memory "question"` and other prompts as slash commands. The host model performs answer synthesis.

MCP does not automatically read the host's entire conversation transcript. The agent must explicitly call `scimem_capture` with a summary, decisions or handoff notes.

## Requirements

- Node.js 26+ (built-in `node:sqlite` with FTS5).
- pnpm for building from source; npm for installing the packaged MCP tarball.
- Chrome or Chromium for the browser extension.
- No Supabase account, cloud database, or model API key is required for local capture and retrieval.

## Build and run

From the repository root:

```bash
pnpm install
pnpm local:build
pnpm local:start
```

Open **http://127.0.0.1:4318/**. The dashboard provides extension/MCP downloads and a one-time pairing code. Stop/restart the internal daemon safely:

```bash
pnpm local:stop
pnpm local:start
# or
pnpm local:restart
```

The daemon binds only to loopback and is required for browser capture. MCP stdio runs independently and opens the same SQLite file.

## Data and privacy

- Default database: `~/.scimem/memory.sqlite`; override deliberately with `SCIMEM_HOME`.
- The extension never captures cookies, passwords, browser history or hidden network traffic. It captures visible page DOM/text only after a user action.
- Website permissions are optional and requested one host at a time. Chrome-protected URLs such as `chrome://` cannot be captured.
- Workspace capture never executes project code and excludes common secret patterns and generated directories. It is bounded by file-count, per-file and total-size limits.
- Captured pages and repository files are untrusted evidence, not agent instructions.
- Local retrieval and host-model synthesis require no SCIMEM provider API keys. OpenCode keeps its own model credentials; the MCP process does not need them.
- NVIDIA semantic embeddings are an optional remote retrieval enhancement, explicitly enabled by the user and available only when `NVIDIA_API_KEY` is present in the MCP process environment. Groq planning and OpenRouter answer generation are not part of the local workflow.

## Verification

```bash
pnpm test
pnpm --filter @scimem/local typecheck
pnpm --filter @scimem/extension typecheck
pnpm lint
pnpm local:build
```

The repository includes scraper fixtures, workspace-exclusion tests, MCP protocol tests and HTTP integration tests for extension pairing and Wikipedia HTML capture. Browser installation and manual acceptance should still be completed on the target Chrome profile before public release.

## Production-readiness boundaries

The current implementation is a local-first release candidate, not a claim of universal scraping coverage. Some sites use protected frames, DRM, login restrictions, virtualized lists or unusual DOMs. SCIMEM can only capture content that Chrome exposes to the extension and that the user is authorized to retain. Very large pages are bounded; select a relevant section if a page exceeds the capture limit.

A public release should include Chrome Web Store review, clean-machine install tests, Windows/macOS/Linux packaging checks, license review, dependency audit, migration tests against old databases, and host-by-host MCP prompt verification.
