# SCIMEM

**Local-first developer memory for web research and AI coding agents.**

One Scimem runtime provides the local SQLite memory engine, dashboard, terminal CLI and an MCP server. The Chrome extension captures readable web pages and sends them to that same local database after an explicit user action. You do not need to download or install a separate MCP package.

## Public website (Vercel)

The product website lives in `apps/website`, separate from the legacy cloud dashboard in `apps/web` and the local runtime in `apps/local`. It is a **static Next.js export**, so Vercel hosts only the landing page, documentation, and two real downloadable archives; the user's SQLite database and MCP server remain local.

```bash
pnpm install --frozen-lockfile
pnpm site:build
pnpm site:verify
pnpm site:dev # http://localhost:3005
```

The website is committed as a **prebuilt static export** in `apps/website/out/`, so Vercel needs no npm install or Next.js build. Select only the **website** app, set Framework to **Other**, and use the included `apps/website/vercel.json`. See **[VERCEL_DEPLOY.md](VERCEL_DEPLOY.md)** for the exact settings and update process. The public npm package is not published yet; the website distributes the verified versioned `.tgz` archive directly.

## Three steps

**1. Install and start the local runtime.** Requires Node.js 26+ and npm.

```bash
# Local release archive, until the npm registry package is published:
npm install --global /path/to/scimem-0.3.0.tgz
scimem start
```

Open **http://127.0.0.1:4318/**. Once Scimem is published, replace the tarball path with `npm install -g scimem`. The public registry package is not published yet.

**2. Install the one Chrome extension ZIP.** Download `scimem-extension.zip` from the dashboard, extract it, then go to `chrome://extensions` → Developer mode → Load unpacked. In the dashboard generate an **extension code**, enter it in the extension, choose a project and capture a webpage.

**3. Pair your AI agent.** In the dashboard select OpenCode, Codex or Claude Code and generate a **separate MCP code**. In the terminal run one command:

```bash
scimem connect opencode
# or
scimem connect codex
# or
scimem connect claude
```

Paste the dashboard's eight-character MCP code when prompted. The CLI stores an agent-specific local credential and registers the MCP for that agent. Restart the agent. For any other MCP-compatible agent use `scimem pair my-agent`, then register the stdio command `scimem mcp --client my-agent` in its settings.

**MCP availability depends on the local Scimem server.** When the server stops, a new MCP session cannot start and existing MCP tools fail authorization. Restart it with `scimem start`.

## Working with memory

```bash
cd /path/to/project
scimem init my-project
scimem capture notes.md
scimem search "our architecture decision"
scimem ask "What did our captured notes recommend?"
scimem tools
scimem doctor
```

Captured web pages, notes and coding-session summaries share the same local SQLite database at `~/.scimem/memory.sqlite` (override with `SCIMEM_HOME`). Search is project-specific by default; `scimem_search_all` is an explicit cross-project operation. Source URLs, titles, dates and IDs remain available for citations. Optional NVIDIA semantic embeddings and Groq/OpenRouter answer calls require separate configuration/opt-in; the CLI defaults to local evidence.

## Docs and checks

- [Install and pair clients](docs/NPM_AND_CLIENT_SETUP.md)
- [MCP tools and extension architecture](docs/MCP_TOOLS.md)
- [Capture, retrieval and source grounding](docs/CAPTURE_TO_ANSWER.md)
- [Detailed setup](docs/INSTALL_AND_USE.md)

From the source checkout:

```bash
pnpm install
pnpm test
pnpm lint
pnpm --filter @scimem/local typecheck
pnpm --filter @scimem/extension typecheck
pnpm local:build
node scripts/verify-packages.mjs
```

The release produces **two files**: `scimem-0.3.0.tgz` and `scimem-extension.zip`. The extension captures only currently rendered content; virtualized older chat messages cannot be guaranteed. A single source is limited to 500,000 readable characters; total local storage is bounded by disk capacity.

## License

A license has not been selected yet. Choose a license and add a `LICENSE` file before distributing Scimem as open-source software or publishing its npm package.

### Two exports, one memory library

Use **Compressed AI Handoff** in the dashboard or extension to create a small, citation-backed context brief suitable for dropping into another AI agent. Optional Groq/OpenRouter analysis compresses the relevant evidence. Use **Full Project README** to export **all** saved sources in the selected project with complete captured text and original URLs. Both support Markdown drag, copy and download; neither silently includes data from other projects.

In an AI coding client, simply ask the client to use Scimem project memory. Scimem's MCP tools return saved evidence; **the client's selected model** writes the answer. MCP slash prompts are kept short, but how they appear in the editor is controlled by the client.

### Connect an AI agent to a memory project

After pairing a coding client from the dashboard, select an existing saved dataset with **`scimem_connect`**. OpenCode 2.x has a native silent `/scimem connect arkeye` command after `scimem connect opencode` installs the OpenCode integration. Use `/scimem disconnect` to revoke project access without deleting saved sources. Codex and Claude use the corresponding MCP tools or client-specific skill instructions. See [Project-connected MCP workflow](docs/MCP_PROJECT_CONNECTION.md).

### Chrome capture authorization and stable extension updates

If capture reports `401 Local authorization required`, the updated side panel takes you back to the Extension pairing screen (not the MCP pairing screen), preserving your selected project and captured source database. Generate a fresh **Extension code** in http://127.0.0.1:4318/ and enter it. For persistent updates use `scimem extension install --path /same/folder/Chrome/loaded`; future `scimem start` runs refresh in that folder. Chrome must still Reload the unpacked extension after a code update. See [Install and client setup](docs/NPM_AND_CLIENT_SETUP.md).
