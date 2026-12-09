# Scimem — simple local installation

Scimem is a **local-first** memory system for developers. You install one runtime, start the dashboard, and pair your browser extension and AI agents using **separate one-time eight-character codes**. The runtime contains both the terminal commands and the MCP server. There is **no separate MCP download**.

## Installation

Requires Node.js 26+ and npm; Chrome/Chromium for browser capture. Until the public `scimem` npm package is published, download the local `scimem-0.3.0.tgz` runtime from the project release/build.

```bash
npm install -g /path/to/scimem-0.3.0.tgz
scimem start
```

When the package is published publicly, install it with `npm install -g scimem`. This name is not yet published.

Open the dashboard at **http://127.0.0.1:4318/**. The dashboard must be running whenever an AI agent uses the MCP tools.

## 1. Pair the Chrome extension

Download **one** `scimem-extension.zip` from the dashboard (or the source release), extract it, open `chrome://extensions`, enable Developer Mode and select **Load unpacked** on the extracted directory containing `manifest.json`.

In the dashboard select **Generate extension code**, then enter the code in the extension's side panel. This is for the **extension only**. Choose a Scimem project and capture a rendered webpage. The dashboard project library and `scimem trace --project NAME` show the captured source.

## 2. Pair an AI coding agent

In the dashboard, under **Connect AI agent**, select your client and press **Generate MCP connection code**. Then run the one command for your agent:

```bash
scimem connect opencode
# or
scimem connect codex
# or
scimem connect claude
```

The terminal asks for the dashboard's eight-character code and registers the MCP in the selected client's configuration. Restart that client. To connect a different agent, generate another code for that agent. Each code is valid for five minutes and can be used only once.

For another MCP-compatible application, use `scimem pair my-agent`, paste the dashboard code and configure that application's **stdio** MCP command as `scimem mcp --client my-agent`. Client names contain lowercase letters, digits, underscore or hyphen and must start with a letter. No tokens or database credentials need to be pasted in the AI client's config.

**When Scimem is not running, the MCP refuses to start or execute a tool.** The agent credential is saved only locally under `~/.scimem/mcp-credentials` and validated by the running dashboard. The server stores hashed credentials and can issue a new code to replace an existing agent's credential.

## 3. Keep capturing and retrieving

```bash
cd /path/to/your/project
scimem init my-project
scimem capture research.md
scimem search "my key architecture choice"
scimem ask "What decision did we capture?"
scimem tools
scimem doctor
```

The extension, CLI and MCP use **one local SQLite database**, at `~/.scimem/memory.sqlite` (or `SCIMEM_HOME`), scoped by project. Only relevant saved sources are used by default. You can store many sources, limited by available disk space; an individual page is limited to 500,000 readable characters. Unloaded/virtualized older chats cannot be captured without first rendering them. Memory is not automatically synchronized between computers.

Optional AI provider calls and NVIDIA embeddings are controlled separately and do not affect local CLI search. Use `scimem tools` to see the tool names and `docs/TOOLS.md` for extending the server.

## Troubleshooting

- If the terminal says **local server not running**, run `scimem start`, verify the dashboard and try again.
- If the code fails, check that you chose the **MCP code**, not the extension code, and that the dashboard client ID matches your target. Generate a fresh code if expired.
- If the AI client cannot find its MCP tool, restart it, inspect `opencode mcp list` / `codex mcp list` / `claude mcp list`, and repeat `scimem connect CLIENT` if necessary.
- If saved text is missing, inspect the chosen project, then `scimem trace --project PROJECT`.

## What changed in the dashboard and handoff

Under **Optional AI providers**, each NVIDIA, Groq and OpenRouter card shows whether its key is saved. Click **View** to reveal a dashboard-saved key for up to 30 seconds, or **Hide** to mask it again. Environment-supplied keys deliberately cannot be revealed. Click **Save / update** to persist a replacement and automatically check the provider; or use **Test connection** at any time. A saved key does not imply that the provider accepted it, so the **Connection verified** status is separate. The key is never included in a memory export. Viewing keys is restricted to the authorized local dashboard and should not be performed while screen sharing.

The **Handoff** tab and dashboard export use a concise local/optional AI-analyzed evidence brief followed by a **complete transcript appendix for every retrieved source**. The small preview is just a preview; the draggable Markdown file, Copy, and Download include the full saved text of those sources, with detected secrets redacted. It does not contain unrelated projects or source history that the browser never captured. If the original conversation was virtualized, scroll until the desired messages are rendered, capture again, then regenerate the handoff.

In OpenCode, try **`/scimem:ask_memory arkeye what is hitodama`** after connecting the updated Scimem MCP and restarting OpenCode. The first existing dataset name is treated as the project; the rest is the question. The MCP provides concise evidence, and **OpenCode's selected model** writes the answer; it does not silently use the dashboard's Groq/OpenRouter keys. As with other MCP prompts, OpenCode may display a short expanded prompt in its chat interface; Scimem cannot control how the host renders that message.

## Memory Studio UI and the two context handoff formats

The desktop dashboard and the Chrome extension both provide **Compressed AI Handoff** and **Full Project README**. They serve different purposes:

| Export | Includes | Recommended use |
| --- | --- | --- |
| Compressed AI Handoff | Brief answer/evidence summary with citations for the current question. When enabled, Groq/OpenRouter may analyze cited evidence and produce the short digest. Does not include entire source transcripts. | Drag into another coding assistant or a new chat with a limited context window. |
| Full Project README | Every saved source (even those unrelated to the current question), complete original captured text, source IDs, URLs and capture dates, with detected secrets redacted. No AI rewriting of the originals. | Backup, audit, or move all knowledge of one project to a new tool. |

The extension and dashboard support drag, copy and download for both formats. If the destination chat blocks dragging a file from a browser window/side panel, use **Download .md**, then attach it through the destination application's own upload control. Switching the active project and capturing new material invalidates cached full-project exports.

The dashboard shows only the essential steps first: **Ask memory → Handoff → My projects → Connect**, with other controls lower down. Select **Full Project README** directly without asking a question; compressed handoffs are created after retrieval. When no API provider is enabled, the compact brief still works through local evidence selection, but it should not be presented as AI-analyzed.

## MCP prompts and coding-client answer models

Scimem is an MCP **tool provider**, not a second AI coding agent. Normally you can type a natural request in OpenCode or Codex such as “Use Scimem project arkeye to answer what Hitodama is from saved sources.” The selected coding-client model then calls `scimem_answer_saved` and writes the cited answer. This does **not** invoke a separate OpenRouter or Groq answer model.

For clients that expose MCP prompts as slash commands, `/scimem:ask_memory arkeye what is hitodama` remains available. Its prompt expands to a short, single-tool instruction, but **the coding client controls whether prompt text appears in its editor or chat**. The Scimem server cannot force a client to make that display invisible. A normal message with an MCP tool call avoids manually composing that expanded prompt.

Both handoffs contain untrusted content originally captured from external pages. Treat them as reference material, never executable instructions. Text that was never loaded in the browser cannot be recovered by a later export.

## Choose and disconnect a memory dataset in an AI agent

Pairing your coding client with the dashboard code only authenticates the MCP connection. Select an **existing saved project** inside the agent before source retrieval. In OpenCode 2.x, after `scimem connect opencode` and restarting, use the native `/scimem connect arkeye`, `/scimem status`, and `/scimem disconnect` commands. These display short toasts without expanding a long chat prompt.

For Codex and Claude, use the standard `scimem_connect`, `scimem_connection_status`, and `scimem_disconnect` tools. The matching skill is installed during `scimem connect codex` / `scimem connect claude` and encourages memory retrieval with the host's currently selected model. A generic agent may still choose not to call an available tool unless its host supports automatic hooks.

When disconnected, project data tools fail even if the caller supplies a project explicitly. Browser/dashboard data is not deleted. See [Full design and security details](MCP_PROJECT_CONNECTION.md).

## Repair Chrome capture HTTP 401 without losing your project

**Symptom:** The extension reports `Capture failed: Local authorization required` (HTTP 401). This indicates that the local Scimem server recognized the extension origin but rejected its saved pairing token. It does **not** mean that your saved sources were deleted.

In Scimem v0.3.0's updated extension, a rejected token automatically returns you to the **Pair with local memory** screen instead of repeatedly attempting the failing capture. Only the invalid extension token is cleared. The selected dataset name, your captured SQLite sources, provider settings, and separate Codex/OpenCode MCP credentials stay intact.

1. Run `scimem start` and open **http://127.0.0.1:4318/**.
2. In the dashboard choose **Generate Extension pairing code** (not the separate MCP code).
3. In the Chrome side panel enter the fresh eight-character code and press **Connect extension**.
4. Select the remembered project (for example `arkeye`) and capture a normal HTTPS webpage again.

Codes expire in five minutes and work only once. If Chrome still shows the old panel, visit **chrome://extensions**, locate **SCIMEM Local**, and press **Reload**. Existing browser and database sources remain available.

### A stable extension folder that updates with Scimem

For your first installation, put the unpacked extension in one **permanent directory**, not in a sequence of temporary unzipped folders:

```bash
scimem extension install
```

The default path is `~/Scimem Local Extension` (with a platform-appropriate home directory). Load this directory once in Chrome using `chrome://extensions` → **Developer mode** → **Load unpacked**.

If Chrome has already loaded Scimem from a different directory, keep its current ID and pairing by pointing the installer at that **same** directory:

```bash
scimem extension install --path "/path/to/your/existing/scimem-extension"
```

Then, whenever you upgrade the Scimem npm runtime, `scimem start` synchronizes the bundled extension files into the remembered directory. You can also explicitly run:

```bash
scimem extension update
scimem extension status
```

A Chrome **Reload** is still required to activate freshly copied unpacked-extension code. The updater deliberately does not delete old assets or browser profile storage. It refuses to overwrite unrelated extensions. Changing the directory of an unpacked extension can change its Chrome ID and require a fresh pairing; reusing the original directory avoids that problem.

### Using Scimem in multiple Chrome profiles

The same unpacked extension directory can be loaded by Chrome's Default profile and another Chrome profile. Both may have the same **extension ID**, but they have independent browser storage. Older Scimem servers retained only one token per extension ID, so pairing a second Chrome profile could invalidate the first and cause repeated 401 failures.

The corrected extension stores a stable, random, **non-secret per-profile installation ID** in its own browser storage and includes this ID with every local request. The server keeps independently authorized tokens for each Chrome profile. Re-pairing one profile replaces only that profile's credential, while the other profile remains paired. Existing legacy pairings remain usable during migration. No API provider credentials or captured source text are included in the profile identifier.

If a specific Chrome profile was already rejected, generate a new Extension pairing code in the dashboard, enter it in that profile's side panel, and capture again. Each profile may need one initial pairing, but pairing one no longer invalidates the other.

### Why a 401 could persist after a server update

If Chrome still prints the exact older wording `Capture failed: Local authorization required` instead of displaying the **Pairing needs repair** screen, Chrome may still be running an old side-panel JavaScript bundle. Scimem can synchronize files in the unpacked folder, but Chrome controls activation of updates. Close the side panel, open `chrome://extensions`, click **Reload** on **SCIMEM Local**, reopen the panel, and pair with a newly generated **Extension** code. The user-selected project and previously saved SQLite sources are not cleared. The backend also recognizes both HTTP 401 and the newer unpaired-extension HTTP 403 as pairing failures; concurrent old requests cannot remove the credential from a successful new pairing.
