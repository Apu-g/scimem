# Deploy the SCIMEM public website to Vercel

SCIMEM uses a **hybrid, local-first architecture**:

- **Vercel:** a public static Next.js website with product information, real downloadable release archives, technical documentation, and setup instructions.
- **User's computer:** the SCIMEM runtime, localhost dashboard, SQLite memory database, browser capture bridge, and MCP server.
- **Optional:** NVIDIA, Groq and OpenRouter calls from the user's local runtime, only when configured and enabled.

**Do not deploy `apps/local` or the legacy `apps/web` cloud dashboard to Vercel.** The public website is the new `apps/website` package.

## Before deployment

1. Ensure your changes are pushed to the GitHub repository you intend to deploy. The current repository has existing uncommitted work; **review the diff before committing**. Do not include `keys.txt`, `.env` files, `.scimem/`, SQLite files or credentials.
2. The repository root contains `vercel.json` and the workspace lockfile. **Use the repository root as Vercel's Root Directory**, not `apps/website`.
3. The website release assets are committed in `apps/website/public/downloads/` and are only ~350 KB together. The site does not need npm registry publishing or GitHub Releases to serve its downloads.
4. Check the site locally:

   ```bash
   corepack enable
   pnpm install --frozen-lockfile
   pnpm site:build
   pnpm site:verify
   pnpm site:dev
   ```

   Visit http://localhost:3005/.

## Vercel dashboard: deploy in a few minutes

1. Sign in to https://vercel.com/ and choose **Add New → Project**.
2. Import the GitHub repository containing SCIMEM.
3. Leave **Root Directory** set to the repository root (`./`).
4. Use **Framework Preset: Other**. The site is statically exported Next.js, and the repository's `vercel.json` explicitly configures its build.
5. Confirm the settings from `vercel.json`:
   - **Install Command:** `corepack enable && pnpm install --frozen-lockfile`
   - **Build Command:** `pnpm --filter @scimem/website build && pnpm site:verify`
   - **Output Directory:** `apps/website/out`
6. **Node.js build version:** choose a version supported by Next.js 15 and pnpm 12 (Node.js 24 is suitable). This is for building the *website*, not for running SCIMEM's local CLI. Users of the runtime still require **Node.js 26+**.
7. No SCIMEM database, API keys, Supabase credentials, authentication tokens, or other secrets are required in Vercel. Leave them unset.
8. Click **Deploy**. Vercel will install dependencies, statically generate the site, verify internal links and archive checksums, and publish the output.
9. Open the deployed URL and check:
   - `/` — landing page
   - `/download/` — download the real `scimem-0.3.0.tgz` and `scimem-extension.zip`
   - `/docs/` — all 12 guides
   - `/docs/opencode/`, `/docs/codex/`, `/docs/claude/`
   - `/architecture/` and `/privacy/`

Optional: Set `NEXT_PUBLIC_SITE_URL` to the final custom HTTPS domain and redeploy for correct absolute Open Graph image URLs. Vercel preview URLs are used automatically when available.

## What new users do

1. Open the public Vercel website and click **Download**.
2. Download `scimem-0.3.0.tgz`. Install Node.js 26+, then run:

   ```bash
   npm install -g /path/to/scimem-0.3.0.tgz
   scimem start
   ```

3. Open **http://127.0.0.1:4318/** on that same computer.
4. Download `scimem-extension.zip`, extract it, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the folder containing `manifest.json`.
5. In the **local** dashboard generate an **Extension pairing code** and enter it in the extension. Choose a project and capture a webpage.
6. In the **local** dashboard generate an **MCP pairing code** for the AI agent, then run one of:

   ```bash
   scimem connect opencode
   scimem connect codex
   scimem connect claude
   ```

   Paste the code when prompted and restart the agent. OpenCode users can run `/scimem connect PROJECT`; other agents can invoke `scimem_connect` through MCP. Read the corresponding website guide for details.

The local server must be running for extension capture and MCP retrieval. The public website does **not** access localhost or store project data.

## Release updates

When you change the runtime or extension, rebuild the two release artifacts and refresh the website copies:

```bash
pnpm build
node scripts/verify-packages.mjs
pnpm site:release
pnpm site:build
pnpm site:verify
```

Then review and commit the updated `apps/website/public/downloads/` files and `apps/website/lib/release-manifest.json`, and push. Vercel redeploys automatically.

**Versioning:** The current website and package generator target release `0.3.0`. When releasing a new version, update the runtime/package generator, `scripts/sync-website-downloads.mjs`, `scripts/verify-website-release.mjs`, and the website download/installation copy together. Do not silently relabel an old archive as a new release.

## Boundaries and troubleshooting

- Vercel is not a suitable persistent filesystem for `~/.scimem/memory.sqlite` or a long-running local MCP stdio process. Only the static website is deployed.
- The public `scimem` npm registry name is **not yet published**. The website intentionally uses a real downloadable `.tgz` instead of a nonworking `npm install -g scimem` command.
- For missing sources, verify the selected project and use the local Sources search.
- For extension pairing failures, reload the unpacked extension and generate a fresh **Extension** code.
- For coding agent pairing, generate a separate **MCP** code for that client and restart the agent after registration.
- Vercel does not automatically publish a Chrome Web Store listing. Unpacked extension installation is required until that separate distribution step is completed.
