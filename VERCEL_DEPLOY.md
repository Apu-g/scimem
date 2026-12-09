# Deploy SCIMEM's public website to Vercel (no npm downloads)

SCIMEM uses a **hybrid, local-first architecture**:

- **Vercel:** public static marketing pages, docs, and real downloadable release archives.
- **User's computer:** local SQLite memory, localhost dashboard, Chrome extension capture, and MCP server.
- **Optional:** configured NVIDIA, Groq and OpenRouter services called from the user's local runtime.

## Why this deployment does not install dependencies

The repository contains several applications and a large pnpm workspace. A default Vercel Next.js build may download Next.js, SWC, Rolldown, and unrelated monorepo packages. This can be slow or fail when the npm registry is unreliable.

**The website is now prebuilt and checked into Git as a static Next.js export** under `apps/website/out/` (about 2.2 MB). Vercel does not need to run pnpm, npm, Next.js, or download any build packages. The committed static HTML, CSS, JS, documentation, and archives are served directly.

Both `vercel.json` files (repository root and `apps/website`) specify a no-install build and run a self-contained static-export integrity check before publishing.

## Vercel setup — select only the website

1. Ensure the latest website changes, including **`apps/website/out/`**, are pushed to GitHub.
2. In https://vercel.com/new, import the SCIMEM GitHub repository.
3. When Vercel detects multiple applications, select **website** only, not **web** or **extension**.
4. Select **Framework Preset: Other** (not Next.js). This is deliberate: Vercel is serving a **prebuilt static site**, not compiling Next.js.
5. Set **Root Directory** to `apps/website`.
6. Confirm these values (the `apps/website/vercel.json` file also contains them):

   | Vercel setting | Value |
   |---|---|
   | Install Command | `echo SCIMEM prebuilt static site - no npm install required` |
   | Build Command | `node scripts/verify-static.mjs` |
   | Output Directory | `out` |
   | Framework | Other |
   | Environment Variables | None |

7. Click **Deploy**. The build should verify the release hashes and links without downloading `next`, `@next/swc`, `@rolldown`, or unrelated dependencies.
8. Check `/`, `/download/`, `/docs/`, `/docs/opencode/`, `/architecture/`, and `/privacy/` on the Vercel URL.

**Alternative:** If you prefer Root Directory `./` (repository root), the root `vercel.json` has equivalent no-install settings and points Output Directory to `apps/website/out`.

### If the deployment still downloads Next.js or Rolldown

Vercel is using stale project settings or an older Git commit. Open **Project → Settings → Build and Deployment**, set **Framework Preset: Other**, confirm **Install Command** is the echo command above and **Output Directory** is `out`, and redeploy **the latest Git commit**. In the new build logs you should see the verification scripts rather than a pnpm dependency installation.

The messages `Tarball download average speed ... below 50 KiB/s` are **warnings**, not fatal errors. If the install step is still present, copy the final `ERR_PNPM_...` or `Error:` line for exact diagnosis.

## How users install SCIMEM

1. Visit the public website and download `scimem-0.3.0.tgz`.
2. Install **Node.js 26+** on their computer, then:

   ```bash
   npm install -g /path/to/scimem-0.3.0.tgz
   scimem start
   ```

3. Open **http://127.0.0.1:4318/** locally.
4. Download `scimem-extension.zip`, extract it, visit `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select the extracted folder containing `manifest.json`.
5. In the local dashboard, create an **Extension pairing code** and enter it in the extension. Capture a webpage into a project.
6. In the local dashboard, create an **MCP pairing code** and connect a coding agent:

   ```bash
   scimem connect opencode
   scimem connect codex
   scimem connect claude
   ```

   Use a separate code for each client, then restart the client. OpenCode users can run `/scimem connect PROJECT`; other MCP clients can invoke `scimem_connect`. Follow the relevant guide on the website.

The local server must be running for extension capture and MCP retrieval. The public website never hosts the user's SQLite database.

## Updating the public website

Because Vercel serves **committed prebuilt files**, every source change requires regenerating and committing `apps/website/out/`.

On your development machine (where pnpm and Next.js are already installed):

```bash
cd /home/apu/Desktop/scimem
pnpm site:build
pnpm site:verify
git add apps/website/out/
git add apps/website/ apps/website/vercel.json vercel.json .gitignore VERCEL_DEPLOY.md
git status --short
```

Review the staged changes and ensure no credentials or unrelated files are included before committing and pushing. Vercel will deploy the updated static files without npm installation.

For a new runtime or extension release, first regenerate the two archives and manifest:

```bash
pnpm build
node scripts/verify-packages.mjs
pnpm site:release
pnpm site:build
pnpm site:verify
```

Then stage the changed website files, including `apps/website/out/`, and push. Keep the release version and the documented installation commands in sync.

## Security and scope

- Do **not** deploy `apps/local` or the older `apps/web` cloud dashboard as the public website.
- Do **not** add API keys, `.env`, `keys.txt`, SQLite data, or private captures to the repository or Vercel.
- The public npm registry package and Chrome Web Store listing are not published yet; the site distributes real versioned release archives.
- The static export includes public website code only; no local project memory or private runtime data is included.
- The static website does not provide hosted MCP or encrypted multi-device synchronization.
