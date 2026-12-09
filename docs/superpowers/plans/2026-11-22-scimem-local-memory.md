# Scimem local developer-memory milestone — Implementation Plan

> **For agentic workers:** Execute incrementally; the cloud implementation must keep working during migration.

**Goal:** Working local-first project memory with SQLite FTS5, source-preserving compression, CLI, developer UI and opt-in Groq/OpenRouter/NVIDIA.

**Architecture:** Node 26 built-in SQLite holds project-scoped immutable captures, an FTS index, citation links, optional embeddings, and queries. A shared local store feeds a TypeScript CLI and a localhost-bound daemon serving a developer dashboard. The deterministic context compiler selects verbatim, relevant evidence under a token budget; Groq may plan searches, NVIDIA may embed, and OpenRouter may answer only after explicit opt-in. Existing Supabase code is not replaced in this milestone.

**Tech Stack:** TypeScript 5.9, Node 26, node:sqlite FTS5, built-in HTTP and Vitest, optional HTTPS model endpoints.

**Spec:** SCIMEM_IMPLEMENTATION_GUIDE.md and new local-first user requirements.

## Global constraints
- Preserve the original sources, citations, URLs, dates, and negations.
- Cloud model calls are explicitly opt-in; keys stay server-side and never enter extensions.
- Loopback HTTP only; API authorization and CORS/Origin restrictions.
- Preserve existing cloud extension and dashboard behavior.
- CLI must be usable offline with no Supabase account.
- Do not commit secrets or live local databases.

## Tasks
- [x] Inspect existing project and relevant capabilities.
- [x] Write failing tests for compression, project isolation, and FTS capture.
- [x] Implement SQLite store and deterministic context compiler; rerun tests.
- [x] Add optional Groq planner, NVIDIA embeddings and OpenRouter answer adapters; test fallback semantics.
- [x] Expose versioned local API with token authentication and a cockpit UI.
- [x] Add CLI commands and project binding.
- [x] Update developer runbook and progress notes.
- [x] Verify unit tests, typechecks, builds and an end-to-end local smoke test.

## Review focus
1. Project isolation and local API access from other origins
2. Sensitive material never sent to a model without explicit opt-in
3. Negations, identifiers and dates not lost in compression
4. Efficient memory usage on large pages and search query escaping
5. Migration without changing the working cloud routes

## Explicitly deferred
Cloud-to-local import/export, production ANN sqlite-vec index, multi-agent automation, chat-platform-specific capture adapters, direct extension pairing, MCP transport, Git hook installation, automatic URL reopening and encrypted sync.
