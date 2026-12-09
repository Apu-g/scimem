# Scimem end-to-end acceptance and edge-case checklist

This is a manual QA plan for the local MCP + SQLite + HTTP bridge + Chrome MV3 extension + dashboard, last reviewed November 25, 2026. It does not require installing another Scimem copy or revealing API keys.

## 0. Environment and test data

- Repository: `/home/apu/Desktop/scimem`
- Running dashboard: `http://127.0.0.1:4318/`
- Existing unpacked Chrome extension: `/home/apu/Desktop/scimem-extension (8)`
- Installed MCP: `/home/apu/.local/share/scimem/node_modules/.bin/scimem-mcp`
- Use two disposable *names* in the UI: `SCIMEM_QA` and `SCIMEM_QA_OTHER`. Saved manual test sources will remain in SQLite unless separately cleaned up.
- Exact marker for source validation: `NEBULA-CAMERA-QA-742`. Paste it only into the test content, not the general web page.
- Never paste a real API key, private credential, personal chat, or password into test sources.
- For test reproducibility, start a fresh Chrome side panel and keep one browser window active while capturing.

### Preflight

1. In a terminal: `cd /home/apu/Desktop/scimem && opencode mcp list`. If the *first* result is `No MCP servers configured`, retry once after OpenCode has initialized. Expected: `scimem connected`. An empty initial list is not conclusive on some OpenCode 2.x versions.
2. Open `http://127.0.0.1:4318/` in the same computer's Chrome. Expected: Scimem dashboard, **Projects & captured knowledge**, **Ask Scimem**.
3. Go to `chrome://extensions`; ensure only the intended **SCIMEM Local** entry is enabled. Click **Reload**. Verify its unpacked path matches the directory above. Open its side panel via the toolbar icon. Do not load another unpacked copy unless the extension is missing.
4. OpenCode prompt: `Call scimem_status and scimem_projects, show currentProject and database path only.` Expected: the workspace's bound project (in the Scimem repository, normally `Scimem`) and project list; keys must not appear.

## 1. Core connected workflow

| ID | Condition / action | Expected result |
| --- | --- | --- |
| E01 | Dashboard: choose `SCIMEM_QA`, manually capture title `QA Camera Note`, text `NEBULA-CAMERA-QA-742: connect CSI ribbon; run rpicam-hello; take test.jpg with rpicam-still -o test.jpg.` | Capture succeeds and displays an immutable source ID and project name. |
| E02 | Dashboard: select **Projects & captured knowledge → SCIMEM_QA** and click the new item. | Source count increases; source inspector displays exact text and source ID. |
| E03 | OpenCode: ask it to call `scimem_search` with `project="SCIMEM_QA"`, `question="NEBULA-CAMERA-QA-742"`. | Finds the note; title and source ID match E01. |
| E04 | OpenCode: call `scimem_get_context` with `project="SCIMEM_QA"`, `question="What command is in NEBULA-CAMERA-QA-742?"`, `budget=1000`. | Cited evidence includes the camera command and original source reference; no fabricated URL. |
| E05 | OpenCode: call `scimem_source_read` with E01's ID and `project="SCIMEM_QA"`. | Exact original content is returned, not just the summary. |
| E06 | Dashboard **Ask Scimem → AI answer**: `How do I test a Raspberry Pi CSI camera? Give commands first.` | Direct answer appears with a terminal command, followed by brief steps; context is separate. If on Raspberry Pi OS Bookworm/newer, typical commands are `rpicam-hello --list-cameras`, `rpicam-hello`, `rpicam-still -o test.jpg`. |
| E07 | Dashboard Ask: request `What is NEBULA-CAMERA-QA-742?` with `SCIMEM_QA` selected. | Answer is tied to the saved note and citations; must not present invented historical claims. |
| E08 | Dashboard: **Copy pack** and **Download .md**. Read the resulting file. | Markdown contains project/task, answer (if budget permits), source index with exact ID, URL if saved, and relevant compact evidence. It is much shorter than raw multi-page source history. |
| E09 | Extension: select `SCIMEM_QA` → Ask → enter the camera question → **Get answer**. | Answer appears in the Ask tab. Handoff shows Markdown with project source information and copy/download controls. |
| E10 | Extension: open `https://en.wikipedia.org/wiki/Raspberry_Pi` in an *active* normal tab; capture full page. | Chrome may ask permission for Wikipedia; after allowing, success says project, word count and source ID. Dashboard and MCP show the same new record. |
| E11 | Re-capture exactly the same unchanged page under the same project. | Deduplication: existing source reused; no second source added for exactly identical extracted text. If live page changed, a new source is allowed. |
| E12 | Highlight a single distinctive paragraph on the page; choose **Capture selected text only**. | Source contains just selected text (not the full page), under the correct project. |
| E13 | OpenCode: request `scimem_source_locate` with E10's source ID. | The returned project is precisely `SCIMEM_QA`, regardless of the currently selected project in OpenCode. |

## 2. Negative, boundary, and recovery tests

| ID | Trigger / condition | Expected / pass condition |
| --- | --- | --- |
| N01 | Extension **Capture selected text only** without selecting any text. | Clear error instructing you to select text; no empty source saved. |
| N02 | Switch the active tab to `chrome://extensions` or `chrome://settings` and capture. | Protected Chrome page is refused; no capture created. |
| N03 | Deny the first capture permission request on a new website. | Permission error; selecting **Allow** on a later attempt permits capture. |
| N04 | Dashboard capture with blank project, title, or content. | Validation error; no misleading Saved confirmation. |
| N05 | Enter an invalid URL such as `javascript:alert(1)` in a dashboard capture. | HTTP(S) source URL validation rejects it. |
| N06 | Repeat the same project/text capture twice. | Identical source ID and deduplicated flag; check that other projects can still hold an independent copy. |
| N07 | Save unique text in `SCIMEM_QA_OTHER`. Query only `SCIMEM_QA` for that unique text. | No other-project source appears. Explicit cross-project `scimem_search_all` may find both, with project labels. |
| N08 | Read a `SCIMEM_QA` source ID while requesting `project="SCIMEM_QA_OTHER"`. | Not found/error; source content cannot leak through a wrong project context. |
| N09 | OpenCode `scimem_project_init(project="this")`. | Ambiguous name is rejected. Use an exact project name. |
| N10 | In the already bound Scimem repo, attempt to re-bind to an unrelated project with `scimem_project_init`. | Refused; existing binding is preserved. Use an independent test workspace to test fresh binding. |
| N11 | OpenCode `scimem_source_locate` for a syntactically valid nonexistent UUID. | Helpful source-not-found response, not a false project assignment. |
| N12 | Generate a pairing code in dashboard; enter an incorrect code in a fresh/unpaired extension. | Clear invalid-code response. 5 incorrect attempts trigger a limit; generate a fresh code. |
| N13 | Generate a pairing code and leave it unused for over five minutes. | Expired code must fail; request a new one. |
| N14 | Reuse a successfully claimed code for pairing. | Reuse rejected; paired extension stays working using its saved credential. |
| N15 | Click **Disconnect** in the extension then request sources. | Requires a new pairing. Dashboard still contains saved projects/sources. |
| N16 | Reload extension at `chrome://extensions` after pairing. | Previously paired extension normally retains local stored token and selected project; same extension ID and folder must be kept. |
| N17 | Dashboard select **Local evidence only** and turn off all advanced remote toggles. | Local cited evidence returns without a second hosted answer call. In extension, uncheck **AI answer** for the same behavior. |
| N18 | Ask an unrelated personal project-history question whose answer was never saved. | Scimem must not invent remembered decisions. General technical how-to may still be answered as general guidance if AI answer mode is on. |
| N19 | Test provider fallback *without changing production secrets* using the automated regression `provider-fallback.test.ts`. | Simulated OpenRouter HTTP 401 causes a warning and a Groq answer; no fake OpenRouter success. |
| N20 | Ask for NVIDIA semantic retrieval in a project without stored vectors. | Local lexical result remains usable; explicit semantic mode reports that vectors need indexing. |
| N21 | Dashboard manual capture: explicitly enable NVIDIA embeddings, then ask a related question. | Nonzero embedding count when provider works; semantic retrieval now has vectors. Only do this with data you consent to send to NVIDIA. |
| N22 | Download/drag the Handoff markdown into an AI site that rejects external file drops. | Downloaded .md upload or clipboard paste must still work; do not assume all websites support cross-tab file drag. |
| N23 | Set budget to 1,000 tokens and ask for an extensive explanation. | Source provenance is preserved first; answer/evidence excerpts may be shortened. A larger budget includes more content. |
| N24 | Paste a very long text (more than 500,000 characters) or huge page capture. | Bounded validation rejects oversize content or asks for a selected section; process does not silently truncate the stored note and call it complete. |
| N25 | Try a mostly blank website or JS-only content with no readable text. | Capture refuses unextractable text and suggests selecting the relevant text instead. |
| N26 | Capture a page containing password fields. | The resulting source should not include hidden form credentials. Never test by placing actual secrets in a page. |
| N27 | Restart Chrome, reopen the extension and dashboard. | All stored sources persist across Chrome sessions; pairing survives as long as the same extension ID is retained. |
| N28 | If the local daemon is intentionally stopped using a verified Scimem stop helper, try extension Ask/Projects; then restart. | During downtime, the extension shows a connection failure rather than pretending to save; after recovery, persisted sources return. Do not kill unrelated port 4318 processes. |

### Project-binding isolation test (optional)

Run from an independent empty directory (not inside the bound Scimem source folder):

```bash
mkdir -p ~/Desktop/scimem-qa-workspace
cd ~/Desktop/scimem-qa-workspace
opencode mcp list
opencode
```

In the OpenCode conversation: `Call scimem_status; then scimem_project_init(project="SCIMEM_QA") and scimem_capture(title="Workspace QA",content="NEBULA-CAMERA-QA-742 confirms this workspace is bound correctly."). Return the exact project name and source ID.` Expected: the first command shows no project binding in a fresh directory; initialization binds the new workspace; a subsequent save uses `SCIMEM_QA`. An explicit project argument always takes precedence over the workspace binding.

### Repeatable automated checks

From the Scimem source folder:

```bash
cd /home/apu/Desktop/scimem
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc --noEmit -p apps/local/tsconfig.json
node node_modules/typescript/bin/tsc --noEmit -p apps/extension/tsconfig.json
node node_modules/eslint/bin/eslint.js .
node scripts/verify-packages.mjs
opencode mcp list
```

Smoke-tested in temporary isolated databases: MCP stdio handshake, unbound/ambiguous-project error paths, capture/dedup, locate/search/read/context, project isolation/copy, HTTP bridge extension pairing and auth, owner-only API key settings, invalid URL rejection and source inspection. No production secrets are required for the automated tests.

### Logging a failed test

Record **ID**, *selected project*, exact steps, expected output, actual output/error text, and whether a Source ID was returned. Include the test browser page URL (but never a password/token), approximate time, and whether a refresh/reload changed the result. For drag/drop, note the exact destination site and whether **Copy** and **Download .md** worked.

**Known limitation:** Browser runner automation may be unavailable in the execution environment, so Chrome extension UI and external chat drag/drop require your local interactive check. A passing source/API test proves backend behavior but does not prove Chrome permissions, installed extension ID, or target-app file-drop support.

### Chrome capture authorization regression (December 2026)

- Confirm that the existing Chrome unpacked extension folder is unchanged when updating with `scimem extension update`.
- An invalid extension token should produce a clear **Pairing needs repair** screen, not `Capture failed: Local authorization required`.
- A missing origin pairing (`403 extension_pairing_required`) should also return to the pairing screen.
- A delayed 401 from an older request must not delete a newly paired token; the saved project name and other preferences remain.
- From a clean Chrome profile, generate a code using the dashboard's **Generate Extension pairing code** (not the MCP pairing code); connect and capture a real HTTPS/HTTP page with local permissions.
- Simulate revocation of the token, retry capture, and confirm the extension offers re-pairing; re-pair and capture again without clearing the SQLite data.
- The server must remain strict: unauthenticated capture and cross-profile token reuse should still be denied.
- The dashboard/extension/CLI must use the same installed Scimem runtime; do not create or delete user-owned project sources during automated tests.
- **Chrome manual step:** reload the unpacked extension or restart Chrome to activate rebuilt JavaScript. A local server cannot force a Chrome extension update or silently generate a valid browser pairing credential.

### Recently captured source + cross-agent retrieval freshness

- Capture a real named-entity page such as the Wikipedia source titled `Rajinikanth` into the selected dataset.
- Search for `who is rajnikanth based on our project` (a common alternate spelling). The best hit should be the named page's introductory paragraph and include source ID and original URL, not a generic project's old notes.
- Search the same typo from **Sources → Search saved project evidence** in the Chrome side panel.
- In the connected OpenCode project, a new normal chat question should trigger an **internal `scimem_get_context` MCP call** before model synthesis. The plugin must not append expanded user-visible prompt text. Its output comes from the shared SQLite and is refreshed per new question.
- Verify no supporting evidence returns `no_relevant_evidence`; do not cite irrelevant older sources.
- Download/drag the **Compressed AI Handoff** and **Full Project README**; short uses the corrected query's citations, full contains all captured original project sources.
- With AI enabled on the extension/dashboard, verify provider keys appear as configured; local Sources search remains provider-independent and never spends API tokens.
