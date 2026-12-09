# Scimem MCP developer tool reference

Scimem exposes these named MCP tools over a local stdio server. The extension sends captures to the localhost bridge and both clients read/write one SQLite database. The MCP **does not grant internet search**; it retrieves only user-captured data. The host AI model remains a separate component.

| Tool | What it does | Typical input |
| --- | --- | --- |
| `scimem_projects` | List all local projects and their captured source counts | none |
| `scimem_project_init` | Bind the running coding workspace to a project | `project: "arkeye"` |
| `scimem_capture` | Save a supplied research snippet or decision to one project | `title`, `content`, optional `project`, `url` |
| `scimem_capture_workspace` | Snapshot safe text files in the current coding workspace | optional `project` |
| `scimem_search` | Local FTS5 keyword search for scored source chunks | `question`, optional `project`, `limit` |
| `scimem_search_all` | Deliberately search across all local projects | `question`, `limit` |
| `scimem_get_context` | Local citation pack for the host model; default evidence-only | `question`, optional `project`, `budget` |
| `scimem_answer_saved` | Source-only answer from saved context, or cited verbatim fallback | `question`, optional `project` |
| `scimem_source_read` | Read the complete preserved source by its ID | `sourceId`, optional `project` |
| `scimem_source_locate` | Identify which project contains a source ID | `sourceId` |
| `scimem_source_copy` | Copy a source to another project without deleting the original | `sourceId`, `project` |
| `scimem_trace` | List the project's source title, URL, capture date, and ID | optional `project`, `limit` |
| `scimem_status` | Show local index and workspace health | none |
| `scimem_provider_status` | Check configured AI providers without returning secrets | none |

## Data flow

1. The extension sanitizes the loaded DOM and sends HTML or readable text with metadata to `POST /api/v1/capture`. Pairing and origin checks protect the bridge.
2. The local extractor preserves source text, title, URL and metadata in SQLite, deduplicates within the selected project, and splits it into FTS5-searchable chunks.
3. Optional NVIDIA embeddings are stored per model and chunk. Failed embedding does not discard the original captured text.
4. MCP and CLI search the same SQLite database with project scope, relevance filtering and citations. A retrieval-only operation needs no remote LLM.
5. Source-grounded answer mode provides exact source IDs and citations, never an unsourced list of devices or general world facts.
6. The user may explicitly export the context pack or invoke an optional AI provider.

## Adding MCP tools

The runtime uses `scimem mcp --client <agent-id>`, validates that agent's dashboard-issued MCP credential with the running local server, and verifies it again before each tool handler. Every new MCP tool should retain the authorization guard (`await options.authorize?.()`). An agent's code is distinct from the extension pairing code.

The tool registrations are in `apps/local/src/mcp.ts` (function `makeScimemMcp`). Use a descriptive `scimem_*` name, Zod input schema, and action with bounded output. Do not expose raw database paths from arbitrary inputs or make cross-project search implicit. Reuse `LocalStore` methods from `apps/local/src/store.ts`; avoid direct SQL in MCP handlers. Add a regression test in `apps/local/src/mcp.test.ts` or a new integration test. Build via `pnpm --filter @scimem/local build`, run `pnpm test`, then rebuild the npm distribution via `pnpm local:build`.

## When results are missing

Use `scimem_projects` to check project selection, `scimem_trace` to confirm the source exists, `scimem_source_read` to verify the saved text, and `scimem_search` using distinctive words from the text. A response of `no_relevant_evidence` means the existing captured evidence is insufficient. It is not permission for the AI client to fill the gap from global knowledge. For inaccessible browser content or chats with virtualized messages, load the missing content before capturing again.

## OpenCode memory questions

Use `/scimem:ask_memory arkeye what is hitodama` after registering the Scimem MCP. Its single argument treats a known leading dataset name as the project and the remaining text as the question. Calls to `scimem_answer_saved` use only local evidence, returning source IDs and cited excerpts for the currently selected host model to summarize; they never silently invoke remote Groq/OpenRouter answer generation. Large complete transcripts are available via the dashboard/extension downloadable handoff rather than appended to MCP tool results.
