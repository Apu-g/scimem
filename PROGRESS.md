# SCIMEM — Build Progress

## Local release milestone — 2026-11-22

- **Product surface:** browser extension + stdio MCP only; no standalone SCIMEM CLI distributable.
- **Retrieval:** title+body SQLite FTS5 Porter index, decision-term expansion, relevance scoring, source diversity and optional NVIDIA semantic RRF.
- **Answer synthesis:** delegated to the connected host model (OpenCode uses its selected model); no local Groq planner or OpenRouter answer call.
- **Export:** local extension now exposes a draggable Markdown context card, Copy and Download actions.
- **Installation:** npm package installed user-locally at `~/.local/share/scimem`; the previous `/usr/lib/node_modules` EACCES path is avoided.
- **OpenCode:** global MCP entry registered and `opencode mcp list` reports `scimem connected`.
- **Packaging:** updated MCP and extension ZIPs built; Linux and Windows user-local installers included; both OpenCode config schemas are documented.
- **Verification:** 155/155 tests across 24 files; local/extension typechecks, ESLint, production build and package verification passed. MCP stdio E2E passed for initialization, project binding, capture, search, context compilation, source reading, cross-project search, safe workspace snapshot and prompt discovery. Local HTTP health/capabilities/dashboard checks returned 200.
- **Manual acceptance still required:** Chrome profile does not currently show SCIMEM installed. Load unpacked from `~/Desktop/scimem-extension (8)`, pair it, capture a live page and verify dragging the context card into another AI chat. Browser automation could not complete this final click-through in the build environment.
- **Provider configuration:** no SCIMEM-scoped `NVIDIA_API_KEY` is present in the local process environment; optional NVIDIA semantic retrieval remains unavailable until explicitly configured. OpenCode's own model credentials remain in OpenCode.


Status legend: `TODO` | `DONE` | `BLOCKED`
All dates in `YYYY-MM-DD`. Updated at the end of every step (Agent Protocol rule 7).

| Step | Title | Status | Date | Notes |
|---|---|---|---|---|
| S0.1 | Accounts and keys | DONE | 2026-09-20 | all keys in keys.txt (git-ignored); pnpm 12.5.1 via ~/.local/bin; Vercel pending until S3.3 |
| S0.2 | Repo and tooling check | DONE | 2026-09-20 | git init, PROGRESS.md, DECISIONS.md, .gitignore (secrets guarded), first commit b943b20; GitHub push pending auth |
| S1.1 | Monorepo scaffold | DONE | 2026-09-20 | pnpm workspace, TS strict base, eslint+prettier flat config, @scimem/core with hello(), vitest root config |
| S1.2 | Env and config module | DONE | 2026-09-20 | zod-validated serverEnv()/publicEnv() with fail-fast, .env.example files, real .env.local from keys.txt (git-ignored) |
| S1.3 | Supabase project link and migration flow | DONE | 2026-09-21 | Extensions `vector` 0.8.2 + `pgcrypto` 1.3 installed via Supabase MCP `apply_migration` (recorded as v20260920183239 `enable_extensions`); `select * from pg_extension` returns both rows; local migration file renamed to match recorded version |
| S1.3b | Verify provider facts (embedding model and dimension) | DONE | 2026-09-20 | embed=nvidia/nemotron-3-embed-1b (2048), rerank endpoint verified but account not provisioned, groq=openai/gpt-oss-20b, openrouter=anthropic/claude-sonnet-5 |
| S1.4 | Core schema migration | DONE | 2026-09-21 | 9 tables (Appendix A) + indexes + match_chunks/text_search_chunks applied as v20260920184050; hnsw indexes on embedding::halfvec(2048) expression (pgvector 2000-dim float32 ceiling) |
| S1.5 | Row Level Security + isolation test | DONE | 2026-09-21 | RLS on all 9 tables (policies: 8 tenant + jobs service-only); isolation matrix 36/36 PASS via scripts/s1_5_isolation.mjs (2 real users, own projects) |
| PROTO-A | AI gateway package `@scimem/ai` | DONE | 2026-09-21 | embed (NVIDIA, query/passage), rerank w/ graceful fallback, chatFast (Groq), chatAnswer (OpenRouter); dist exports (webpack fullySpecified) |
| PROTO-B | Web playground E2E (apps/web) | DONE | 2026-09-21 | Next.js 15 + Tailwind v4: password auth, /api/capture (embed→event+chunks, dedupe), /api/ask (retrieve→cite); smoke test PASSED (real NVIDIA + OpenRouter) |
| PROTO-C | Extension capture pipeline (apps/extension + web routes) | DONE | 2026-09-21 | WXT 0.21 side panel (Chrome MV3, React 19, Tailwind v4): password sign-in (session in chrome.storage), project switcher (datalist from /api/projects), Capture tab (executeScript live DOM + captureVisibleTab PNG), Ask tab (project-scoped citations); server: /api/capture-page (cheerio extract→chunk→embed, research_pages upsert + visit_count, html/png snapshots to private `snapshots` bucket), /api/projects, CORS middleware; E2E PASSED (chrome stripping, dedupe, visit bump, storage objects, scoped ask, 404 on unknown project) |
| S2.1 | Chat and embedding clients | TODO | | |
| S2.2 | Rerank client | TODO | | |
| S2.3 | Token counter and fake gateway | TODO | | |
| S3.1 | Next.js app, health, auth helper, CORS | TODO | | |
| S3.2 | Projects endpoints | TODO | | |
| S3.3 | Deploy API to Vercel (early on purpose) | TODO | | |
| S3.4 | Capture endpoint and ingestion pipeline | TODO | | |
| S3.5 | Ask endpoint v1 (hybrid RAG baseline) | TODO | | |
| S3.6 | Trace, research, and query-history endpoints | TODO | | |
| S4.1 | Scaffold and side panel | DONE | 2026-09-21 | WXT 0.21.4 + React 19 + Tailwind v4 (Chrome MV3); toolbar action opens side panel (`sidePanel.setPanelBehavior`); `wxt build` → `.output/chrome-mv3` ready to load unpacked |
| S4.2 | Authentication in the panel | DONE | 2026-09-21 | Password sign-in via supabase-js from the panel; session (access token) in chrome.storage.local; Bearer on every API call; sign-out clears storage |
| S4.3 | API client and project switcher | DONE | 2026-09-21 | `utils/api.ts` JSON helper (editable API base, storage-backed); project name input pinned to the top with datalist autocomplete from GET /api/projects; capture creates the named project on demand |
| S4.4 | Ask tab | DONE | 2026-09-21 | Extension Ask tab posts {question, projectName} → /api/ask; answer scoped to that project's chunks only, with citation sources + model/latency line |
| S4.5 | Capture (ChatGPT adapter first) | TODO | | PROTO-C added full **page capture** (active tab live DOM + screenshot) ahead of the guide's chat-adapters; ChatGPT/Claude/Gemini adapters (guide S4.5–S4.6c) still TODO |
| S4.6 | More capture sources (one sub-step at a time) | TODO | | |
| S4.6a | Selection capture | TODO | | |
| S4.6b | Claude adapter | TODO | | |
| S4.6c | Gemini adapter | TODO | | |
| S4.7 | Research mode with privacy controls | TODO | | |
| S4.8 | Trace tab | TODO | | |
| S4.9 | UI polish and packaging | TODO | | |
| S5.1 | Auth pages and app shell | TODO | | |
| S5.2 | Projects list and create | TODO | | |
| S5.3 | Project overview and analysis | TODO | | |
| S5.4 | Knowledge tab (placeholder) | TODO | | |
| S5.5 | Downloads page | TODO | | |
| S5.6 | Settings and personal access tokens (PAT) | TODO | | |
| S5.7 | Dashboard polish and deploy | TODO | | |
| S6.1 | Knowledge extraction | TODO | | |
| S6.2 | Temporal supersession | TODO | | |
| S6.3 | Authority, freshness, and conflict scoring | TODO | | |
| S6.4 | Active task inference | TODO | | |
| S6.5 | Adaptive retrieval planner | TODO | | |
| S6.6 | Token budget optimizer | TODO | | |
| S6.7 | Context compiler and pack | TODO | | |
| S6.8 | Wire into ask, extension, dashboard | TODO | | |
| S7.1 | Scaffold | TODO | | |
| S7.2 | Login, whoami, project binding | TODO | | |
| S7.3 | ask, trace, research, status | TODO | | |
| S7.4 | capture | TODO | | |
| S7.5 | Sessions and git hooks | TODO | | |
| S7.6 | context command | TODO | | |
| S7.7 | Slash-command REPL | TODO | | |
| S8.1 | stdio MCP server | TODO | | |
| S8.2 | Connect to OpenCode (and test) | TODO | | |
| S9.1 | Worker service and job queue | TODO | | |
| S9.2 | Snapshot and highlighted screenshot | TODO | | |
| S9.3 | Re-crawl and staleness detection | TODO | | |
| S9.4 | Deploy worker | TODO | | |
| S10.1 | Benchmark specification | TODO | | |
| S10.2 | Dataset builder | TODO | | |
| S10.3 | Baseline and ablation runner | TODO | | |
| S10.4 | Metrics and report | TODO | | |
| S10.5 | (Optional) External-evidence freshness experiment | TODO | | |
| S11.1 | Security review | TODO | | |
| S11.2 | Cost and rate guard | TODO | | |
| S11.3 | Docs and demo | TODO | | |

## Local-first developer memory preview (new architecture track)

These stages coexist with the original cloud implementation. They do not mark its uncompleted phases as done.

| L1 | Local SQLite engine + FTS5 + evidence compiler | DONE | 2026-11-22 | Project-scoped sources, chunks, dedup, provenance links, estimated-token context pack with citations; tests passing |
| L2 | Optional Groq/NVIDIA/OpenRouter adapters | DONE | 2026-11-22 | Explicit opt-in remote calls with mocked adapter tests; live provider availability not exercised |
| L3 | Local dashboard, versioned loopback API and CLI | DONE | 2026-11-22 | CLI capture/ask/trace, authenticated localhost API, source timeline and graph; local CLI + HTTP smoke passed |
| L4 | Cloud migration, extension pairing, Git and MCP | TODO | | Planned in docs/LOCAL_FIRST.md; existing cloud workflows intentionally left intact |
