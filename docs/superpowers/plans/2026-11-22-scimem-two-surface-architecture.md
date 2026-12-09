# SCIMEM Two-Surface Architecture Implementation Plan

**Goal:** Ship SCIMEM as a browser research-capture extension plus one cross-client MCP server backed by one local, durable project memory.

**Architecture:** The extension captures the active page's rendered DOM after explicit user action and sends a bounded HTML snapshot to the loopback local engine. A shared extraction pipeline converts that snapshot into structured, searchable text and source metadata before storing it in SQLite. The MCP server opens the same database and exposes prefixed tools, resources, and reusable prompts; the local HTTP daemon remains an internal bridge for browser-to-database writes, not a third client.

**Tech Stack:** TypeScript, WXT/Chrome MV3, Node.js 26+, SQLite FTS5, Cheerio (existing v1 dependency), official MCP TypeScript SDK v2, Vitest, Playwright/Chromium.

## Tasks

- [ ] Inspect the previous v1 Cheerio extractor and preserve its Wikipedia, Claude, ChatGPT, and Gemini selectors.
- [ ] Add a shared local scraper with HTML normalization, article/container selection, metadata extraction, bounded input/output, canonical URL validation, and plain-text fallback.
- [ ] Extend SQLite source metadata and alternate-URL provenance using additive migrations that preserve existing databases.
- [ ] Change extension capture to send a bounded rendered-DOM snapshot and metadata; retain selection-only capture as an explicit alternate mode.
- [ ] Add extraction and integration tests for Wikipedia, generic articles, AI chat pages, empty pages, unsafe markup, deduplication, and source URL persistence.
- [ ] Extend MCP tools for project inference, workspace capture with secret/binary exclusions, cited search/context, source tracing, and safe status.
- [ ] Add MCP prompts for study, pre-coding context, session save, and research synthesis; verify prompt discovery and retrieval over the official SDK.
- [ ] Remove the standalone CLI download/package and CLI install instructions from the product UI; keep only the extension and MCP distribution.
- [ ] Add portable host setup guidance for Claude Code, OpenCode, Gemini CLI, and Codex; explain host-specific prompt/skill invocation.
- [ ] Run full unit, typecheck, lint, build, package integrity, MCP protocol integration, local HTTP integration, and browser extension end-to-end tests.
- [ ] Record release blockers explicitly; do not call the product production-ready unless the full acceptance path passes.

## Safety and compatibility constraints

- Browser capture remains user-initiated; no silent browsing surveillance, cookie capture, or hidden network interception.
- Request only the active website's optional host permission; never request all-host access at install time.
- Reject browser-internal URLs and never execute scripts from captured HTML.
- Keep source content untrusted; prompts must not elevate captured page text into instructions.
- Keep project isolation in every store query.
- Preserve the existing SQLite database and old capture API behavior where possible.
- Do not delete the legacy cloud app or existing local files as part of this change; stop shipping it as a primary user-facing client only after parity tests pass.
