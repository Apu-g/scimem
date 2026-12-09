export type GuideSection = {
  title: string;
  body: string;
  code?: string;
  note?: string;
};
export type Guide = {
  id: string;
  title: string;
  category: string;
  summary: string;
  readTime: string;
  sections: GuideSection[];
};

export const releaseFiles = [
  { name: 'SCIMEM runtime', filename: 'scimem-0.3.0.tgz', path: '/downloads/scimem-0.3.0.tgz', type: 'npm tarball', description: 'The local server, dashboard, SQLite memory engine, CLI, and MCP server. One install.' },
  { name: 'Chrome extension', filename: 'scimem-extension.zip', path: '/downloads/scimem-extension.zip', type: 'unpacked extension ZIP', description: 'Capture pages and saved AI conversations from your browser into your local memory.' },
] as const;

export const guides: Guide[] = [
  {
    id: 'install', title: 'Install SCIMEM', category: 'Get started', readTime: '5 min',
    summary: 'From a fresh computer to a running local memory dashboard.',
    sections: [
      { title: 'Before you begin', body: 'Install Node.js 26 or newer and npm. Chrome or another compatible Chromium browser is needed only for browser capture. The SCIMEM public website is hosted on Vercel; your memory engine and database run on your own computer.', note: 'The public npm registry package is not published yet. Use the downloadable versioned runtime archive below, not npm install -g scimem.' },
      { title: 'Download the local runtime', body: 'Download scimem-0.3.0.tgz from the SCIMEM download page. Keep the archive in your Downloads folder. This single archive already includes the CLI, local dashboard, memory engine and MCP server.', code: '# macOS / Linux (adjust the path if needed)\nnpm install -g ~/Downloads/scimem-0.3.0.tgz\n\n# Windows PowerShell\nnpm install -g "$HOME\\Downloads\\scimem-0.3.0.tgz"' },
      { title: 'Start the dashboard', body: 'Start SCIMEM and open the local dashboard in your browser. This is your private local dashboard, not the public Vercel website. Keep the runtime running while using the extension or MCP tools.', code: 'scimem start\nscimem doctor\n# Open http://127.0.0.1:4318/' },
      { title: 'Create your first project', body: 'Create a memory project from the dashboard, or initialize one from the CLI while inside a working directory. The same named project is used by your extension and AI agents.', code: 'cd /path/to/your/project\nscimem init my-project\nscimem projects' },
      { title: 'Next steps', body: 'Install the Chrome extension to capture pages, then pair an AI coding agent using a separate MCP pairing code. No additional MCP package is required.', note: 'If you use a custom SCIMEM_HOME directory, use the same setting for the local server and CLI. Otherwise memory is stored at ~/.scimem/memory.sqlite.' },
    ],
  },
  {
    id: 'extension', title: 'Install the Chrome extension', category: 'Get started', readTime: '4 min',
    summary: 'Extract the extension, load it in Chrome, pair it, and start capturing.',
    sections: [
      { title: 'Download and extract', body: 'Download scimem-extension.zip from the downloads page and extract it into a stable folder. Do not choose the ZIP file itself when loading an unpacked extension. The folder you choose must contain manifest.json.', note: 'Chrome extensions are not installed by double-clicking a ZIP. Until a Chrome Web Store release is available, use Load unpacked.' },
      { title: 'Load in Chrome', body: 'Open chrome://extensions, enable Developer mode, choose Load unpacked and select the extracted extension folder containing manifest.json. Pin SCIMEM from the Chrome extensions menu for easy access.' },
      { title: 'Pair with your local dashboard', body: 'Start the SCIMEM runtime. Open http://127.0.0.1:4318/, generate an Extension pairing code, then enter that code in the SCIMEM side panel. This code is not the MCP pairing code used by coding agents.', note: 'Extension pairing code: browser extension only. MCP pairing code: OpenCode, Codex, Claude Code or another agent. Both are one-time and short-lived.' },
      { title: 'Capture and search', body: 'Choose your existing project in the side panel, visit a webpage, grant the website-specific permission when prompted, and click Capture complete readable page. Open the Sources tab and search the saved title or ask a question to find relevant evidence. The extension captures currently rendered content, not inaccessible older chat messages.' },
      { title: 'Keep the extension updated', body: 'The runtime can manage a stable unpacked extension directory. Run scimem extension install to create one, or use --path to point it at the directory Chrome already loads. After updates, reload SCIMEM at chrome://extensions.', code: 'scimem extension install\nscimem extension status\nscimem extension update' },
    ],
  },
  {
    id: 'opencode', title: 'Connect OpenCode', category: 'AI agents', readTime: '4 min',
    summary: 'Pair the native OpenCode integration and retrieve project context before answering.',
    sections: [
      { title: 'Start SCIMEM and generate an MCP code', body: 'Open the local dashboard at http://127.0.0.1:4318/. Under Connect AI agent choose OpenCode and generate an MCP pairing code. Do not use an Extension pairing code.' , code: 'scimem start' },
      { title: 'Pair OpenCode', body: 'Run the command below. Paste the one-time MCP pairing code into the terminal when prompted. SCIMEM registers its MCP server and installs the native OpenCode plugin. Restart OpenCode.', code: 'scimem connect opencode\nopencode mcp list' },
      { title: 'Select an existing memory project', body: 'Inside OpenCode, use the native SCIMEM command to connect to a project that already exists in your local SCIMEM database. This does not delete or replace other projects.', code: '/scimem connect my-project\n/scimem status' },
      { title: 'Ask normally, generate code with context', body: 'The native OpenCode integration runs an internal scimem_get_context MCP retrieval before answering each new question. Ask about previous decisions or request code based on saved architecture. The selected OpenCode model generates the code; SCIMEM supplies relevant evidence.', code: 'Based on our saved SCIMEM project decisions, generate a TypeScript\nauthentication middleware. Cite the retrieved source IDs and\nverify the generated code against files in this workspace.' },
      { title: 'Troubleshoot or disconnect', body: 'Verify the connected project and test the MCP retrieval independently. The native preflight may not appear as a visible tool bubble. If evidence is missing, confirm that the captured source belongs to the selected project.', code: 'scimem session status --client opencode\nprintf "What did we decide?" | scimem session recall --stdin --client opencode\n# In OpenCode: /scimem disconnect' },
    ],
  },
  {
    id: 'codex', title: 'Connect Codex', category: 'AI agents', readTime: '4 min',
    summary: 'Register SCIMEM with Codex and retrieve cited project memory.',
    sections: [
      { title: 'Generate a Codex MCP code', body: 'Start SCIMEM, open your local dashboard, select Codex under Connect AI agent and generate an MCP pairing code. Each client gets its own pairing code.', code: 'scimem start' },
      { title: 'Pair and register', body: 'Paste the MCP code when prompted. SCIMEM registers its stdio MCP server with Codex and installs a memory skill to help the agent discover the tools. Restart Codex.', code: 'scimem connect codex' },
      { title: 'Select a project', body: 'Ask Codex to call the scimem_connect MCP tool with the name of an existing project. Once connected, project-scoped retrieval tools use that memory dataset.', code: 'Call scimem_connect with project "my-project".\nThen call scimem_get_context for our architecture decisions.' },
      { title: 'Use context for code generation', body: 'Ask Codex to retrieve evidence before implementing changes. Codex controls whether it invokes additional MCP tools; unlike OpenCode, this client does not use SCIMEM’s native every-question preflight hook.', code: 'First call scimem_get_context to retrieve our saved API design.\nThen implement the endpoint in this repository, cite the\nSCIMEM sources, and run relevant tests.' },
    ],
  },
  {
    id: 'claude', title: 'Connect Claude Code', category: 'AI agents', readTime: '4 min',
    summary: 'Pair Claude Code with SCIMEM’s local MCP memory server.',
    sections: [
      { title: 'Generate a Claude MCP code', body: 'In the running local dashboard select Claude Code and generate a separate MCP pairing code. Do not reuse an OpenCode, Codex or extension code.', code: 'scimem start' },
      { title: 'Pair Claude Code', body: 'Paste the code when prompted. The CLI registers the SCIMEM stdio server with Claude Code and installs the SCIMEM memory skill. Restart Claude Code.', code: 'scimem connect claude' },
      { title: 'Connect your saved project', body: 'In Claude Code, ask it to use the scimem_connect tool with your existing project name. SCIMEM limits subsequent project-scoped retrieval to that selected dataset.', code: 'Use scimem_connect to connect "my-project".\nThen use scimem_get_context to retrieve our saved design decisions.' },
      { title: 'Generate code from saved context', body: 'Ask Claude Code to retrieve relevant saved sources before implementing a feature. The Claude Code host decides when tools are called; SCIMEM does not promise OpenCode-style automatic retrieval hooks in Claude Code.', code: 'Search SCIMEM memory for the authentication plan,\nthen implement it using the current codebase and explain\nwhich saved sources influenced the implementation.' },
    ],
  },
  {
    id: 'custom-mcp', title: 'Other MCP-compatible agents', category: 'AI agents', readTime: '3 min',
    summary: 'Use SCIMEM with any client that supports local stdio MCP servers.',
    sections: [
      { title: 'Pair a custom client', body: 'Create an MCP pairing code for a custom client in the local dashboard. Use a unique lowercase client ID beginning with a letter. Pair that client from the terminal.', code: 'scimem start\nscimem pair my-agent' },
      { title: 'Register the stdio command', body: 'Configure your agent’s MCP settings to launch the SCIMEM executable with the exact client ID you paired. MCP configuration file format varies by host.', code: 'scimem mcp --client my-agent' },
      { title: 'Select a project and retrieve', body: 'Once the MCP connection is active, call scimem_connect with an existing project, then scimem_get_context or scimem_search. The host must support MCP tool discovery and invocation.', note: 'Automatic tool use is controlled by the AI host. Only the current native OpenCode integration includes SCIMEM’s automatic pre-answer retrieval hook.' },
    ],
  },
  {
    id: 'capture', title: 'Capture, search and cite', category: 'Workflows', readTime: '5 min',
    summary: 'Store research, code notes and decisions with source provenance.',
    sections: [
      { title: 'Capture webpages', body: 'Use the paired Chrome extension to capture the currently rendered page or selected text. SCIMEM saves the original readable source, title, URL, timestamp and smaller searchable chunks. Browser content must be visible and accessible in the current page.' },
      { title: 'Capture files from a workspace', body: 'You can capture a local text, Markdown or code file from the CLI. This is useful for architectural decisions, meeting notes, API designs and task summaries.', code: 'cd /path/to/project\nscimem init my-project\nscimem capture docs/architecture.md\nscimem capture README.md' },
      { title: 'Search and ask', body: 'SCIMEM searches the selected project’s SQLite FTS5 index and ranks relevant passages. Optional NVIDIA embeddings enable semantic retrieval. The CLI can print saved evidence without needing a cloud answer model.', code: 'scimem search "authentication decisions"\nscimem ask "How does our pairing flow work?"\nscimem trace' },
      { title: 'Preserve provenance', body: 'Search results retain source IDs, titles, original URLs and capture dates. Use the source-read tool when the agent needs a longer original passage, and verify critical code changes against the actual repository.' },
    ],
  },
  {
    id: 'code-generation', title: 'Code generation with memory', category: 'Workflows', readTime: '5 min',
    summary: 'Use retrieved project decisions to guide implementation, reviews and debugging.',
    sections: [
      { title: 'Connect your coding agent', body: 'Pair the agent and select the existing memory project. OpenCode’s native integration retrieves context automatically; other agents should be explicitly instructed to call scimem_get_context before generating code.' },
      { title: 'Retrieve before implementing', body: 'A strong coding prompt names the target task, asks for SCIMEM evidence and requires checking the current repository. Saved memory is useful historical context, but the codebase remains the source of truth for current implementation.', code: 'Retrieve our saved SCIMEM context about authentication.\nUse it to implement the missing TypeScript tests and handler.\nInspect current files before editing. Cite source IDs and\nrun the affected test suite after making changes.' },
      { title: 'Capture decisions after the work', body: 'After reviewing and testing a change, ask the agent to use scimem_capture to save a concise summary of the implementation, constraints and rationale. This makes the knowledge reusable in future coding sessions.', code: 'Save a SCIMEM project note titled "Auth middleware decision"\nwith the final implementation details, tradeoffs and tests.' },
      { title: 'Keep the model in control', body: 'SCIMEM is not a code generator by itself. It retrieves project memory; the agent’s selected model reads that evidence and generates, edits or reviews code according to its own tools and permissions.', note: 'Always review generated code, especially authentication, data deletion, credentials and deployment changes.' },
    ],
  },
  {
    id: 'handoff', title: 'Compressed context and handoff', category: 'Workflows', readTime: '4 min',
    summary: 'Move a relevant context brief or a complete project export to another AI tool.',
    sections: [
      { title: 'Choose a project and question', body: 'Open the local dashboard or extension and select the project containing your saved sources. Ask a focused question, choose the desired context budget and retrieve the evidence.' },
      { title: 'Compressed AI Handoff', body: 'Copy, drag or download a compact Markdown context pack containing the relevant evidence, source IDs and citations. Optional Groq/OpenRouter processing can help summarize selected evidence when explicitly enabled.', note: 'The compressed handoff is a relevant subset, not a complete archive of every source.' },
      { title: 'Full Project README', body: 'Use the Full Project README export to include all captured original source texts in the selected project. This is useful for an offline backup, auditing or manually transferring project knowledge.', note: 'The export includes only material SCIMEM actually captured. It cannot reconstruct older messages hidden by a website’s virtualized chat interface.' },
      { title: 'Use it in another agent', body: 'Paste the Markdown handoff into another AI conversation or attach the exported file if supported. For MCP-compatible agents on the same computer, prefer direct MCP retrieval so they can query the database on demand.' },
    ],
  },
  {
    id: 'providers', title: 'Optional AI providers', category: 'Reference', readTime: '3 min',
    summary: 'Configure semantic search, query planning and grounded answer generation.',
    sections: [
      { title: 'Start with local retrieval', body: 'FTS5 keyword search, capture and basic evidence retrieval work without any external API keys. SCIMEM is useful even when remote AI providers are disabled.' },
      { title: 'Configure keys in the local dashboard', body: 'Open the local dashboard and use its provider settings to configure NVIDIA, Groq and/or OpenRouter. Keys are stored locally. Provider requests are made only when the corresponding feature is enabled.', note: 'Configured does not mean a provider request will always succeed. Network access, valid credits and provider availability are still required.' },
      { title: 'Provider roles', body: 'NVIDIA can embed source chunks and queries for optional semantic search. Groq can plan additional retrieval queries and optionally synthesize answers. OpenRouter can optionally synthesize grounded answers or compressed summaries. Remote features may transmit selected redacted query or source evidence.' },
      { title: 'Agent answers', body: 'OpenCode, Codex and Claude Code normally use their own selected models to answer from retrieved evidence. SCIMEM does not need to call a second answer model for every MCP retrieval.' },
    ],
  },
  {
    id: 'mcp-reference', title: 'MCP tool reference', category: 'Reference', readTime: '6 min',
    summary: 'Understand the read/write tools available to connected AI agents.',
    sections: [
      { title: 'Connection tools', body: 'scimem_connect selects an existing saved project. scimem_disconnect revokes project access. scimem_connection_status reports the active project. scimem_projects discovers available datasets.' },
      { title: 'Retrieval tools', body: 'scimem_get_context builds a cited context pack for a question. scimem_search searches saved chunks. scimem_answer_saved returns evidence-oriented answer context. scimem_source_read retrieves longer original source text.' },
      { title: 'Capture and provenance', body: 'scimem_capture saves project notes, scimem_capture_workspace snapshots eligible workspace text files, and scimem_trace inspects source provenance. Additional tools are available through the local runtime.', code: 'scimem tools\nscimem session status --client opencode' },
      { title: 'Protocol and security', body: 'The local MCP server uses JSON-RPC over stdio. The client must be paired and connected to an authorized project. The running local server validates the client credential. A separate MCP ZIP or hosted SCIMEM cloud account is not required.' },
    ],
  },
  {
    id: 'troubleshooting', title: 'Troubleshooting', category: 'Reference', readTime: '5 min',
    summary: 'Fix missing sources, stale extensions, MCP connection errors and installation issues.',
    sections: [
      { title: 'The dashboard will not open', body: 'Check that Node.js 26+ is installed and the local server is running. The public Vercel website does not replace the localhost dashboard.', code: 'node --version\nscimem start\nscimem doctor\n# Visit http://127.0.0.1:4318/' },
      { title: 'Extension says pairing required', body: 'Open chrome://extensions and reload SCIMEM. In the local dashboard generate a fresh Extension pairing code, not an MCP pairing code. Paste it in the side panel and retry capture. Reload after updating unpacked extension files.' },
      { title: 'OpenCode / Codex / Claude cannot see SCIMEM', body: 'Run scimem start, pair the correct agent with a fresh MCP code, restart the agent and verify the active project. A disconnected or incorrectly scoped client cannot read saved memory.', code: 'scimem connect opencode\nscimem session status --client opencode\nopencode mcp list' },
      { title: 'A recently captured page is missing', body: 'Check the source in the dashboard Sources list, confirm its project, then search using its distinctive title. The question must be asked against the same connected project. Search does not automatically include all projects.' },
      { title: 'The AI does not call SCIMEM', body: 'The native OpenCode integration has an internal pre-answer MCP recall; it may not show a visible tool bubble. Other hosts control tool invocation. Ask those agents to call scimem_get_context explicitly, or inspect their MCP tool configuration.' },
      { title: 'I changed the runtime or extension', body: 'Use scimem extension update to refresh the registered unpacked directory, then reload the extension in Chrome. Restart the coding agent after changing MCP registration or the native OpenCode plugin.', code: 'scimem extension status\nscimem extension update\nscimem start' },
    ],
  },
];

export const guideIds = guides.map((guide) => guide.id);
export const guideById = (id: string) => guides.find((guide) => guide.id === id);
export const guideGroups = [
  { title: 'Get started', description: 'Install, pair and capture your first source.' },
  { title: 'AI agents', description: 'Connect the coding tools you already use.' },
  { title: 'Workflows', description: 'Turn saved context into useful work.' },
  { title: 'Reference', description: 'Understand the protocol, providers and fixes.' },
] as const;
