import type { Metadata } from 'next';
import Link from 'next/link';
import { Arrow, Check } from '@/components/brand';
import { CopyCode } from '@/components/copy-code';
import { releaseFiles } from '@/lib/content';
import manifest from '@/lib/release-manifest.json';

export const metadata: Metadata = {
  title: 'Download SCIMEM',
  description: 'Download the actual SCIMEM local runtime and Chrome extension. Install locally, pair your AI coding agent, and start using persistent project memory.',
};

function readableBytes(bytes: number) { return (bytes / 1024).toFixed(1) + ' KB'; }

export default function DownloadPage() {
  return <>
    <section className="page-hero"><div className="container"><span className="section-kicker">DOWNLOAD SCIMEM</span><h1>Install locally.<br/><span className="text-accent">Remember everything you capture.</span></h1><p>Two downloads. One shared project memory. Your SQLite database, MCP server and dashboard run on your computer, not on Vercel.</p><div className="page-actions"><a className="button button-solid button-lg" href="/downloads/scimem-0.3.0.tgz" download>Download runtime <Arrow diagonal/></a><Link className="button button-outline button-lg" href="/docs/install/">Installation guide <Arrow/></Link></div></div></section>
    <div className="container page-main">
      <section className="page-section">
        <div className="notice"><strong>Current release: v{manifest.version}.</strong> Requires Node.js 26+ and npm. The npm registry package is not yet published; download the versioned tarball below and install it from your computer. No SCIMEM cloud account is needed.</div>
        <div className="download-grid">
          {releaseFiles.map((file, i) => {
            const data = manifest.files.find(entry => entry.filename === file.filename);
            return <article className="download-card" key={file.filename}>
              <div className="download-card-top"><span className="download-icon">{i === 0 ? '⌘' : '◈'}</span><span className="version-pill">v{manifest.version}</span></div>
              <h3>{file.name}</h3>
              <p>{file.description}</p>
              <div className="file-meta"><span>{file.type}</span><span>{data ? readableBytes(data.bytes) : '—'}</span></div>
              <a href={file.path} download={file.filename} className="button button-solid button-lg">Download {i === 0 ? 'runtime' : 'extension'} <Arrow diagonal/></a>
              {data ? <div className="checksum" title={data.sha256}><Check/><span>SHA-256: <code>{data.sha256.slice(0, 20)}…</code></span></div> : null}
            </article>;
          })}
        </div>
      </section>
      <section className="page-section">
        <span className="section-kicker">QUICK START</span>
        <h2>Run SCIMEM in minutes.</h2>
        <p>After downloading the runtime archive, install it globally from the path where your browser saved it. Start the local server and open the dashboard.</p>
        <div className="quickstart-grid">
          <div><h3>macOS / Linux</h3><CopyCode code={'node --version\nnpm install -g ~/Downloads/scimem-0.3.0.tgz\nscimem start\nscimem doctor'} title="terminal"/></div>
          <div><h3>Windows PowerShell</h3><CopyCode code={'node --version\nnpm install -g "$HOME\\Downloads\\scimem-0.3.0.tgz"\nscimem start\nscimem doctor'} title="powershell"/></div>
        </div>
        <p style={{marginTop:18}}>Open <a className="inline-link" href="http://127.0.0.1:4318/">http://127.0.0.1:4318/</a> after starting the server. This address works only on the computer where SCIMEM is installed.</p>
      </section>
      <section className="page-section">
        <span className="section-kicker">THEN CONNECT</span>
        <h2>From installation to your first AI answer.</h2>
        <div className="next-steps">
          <Link href="/docs/extension/" className="next-step-card"><span>STEP 01 ↗</span><h3>Install Chrome extension</h3><p>Extract the ZIP, load it unpacked and pair using an Extension code.</p></Link>
          <Link href="/docs/opencode/" className="next-step-card"><span>STEP 02 ↗</span><h3>Pair an AI coding agent</h3><p>Use a separate MCP code to connect OpenCode, Codex or Claude Code.</p></Link>
          <Link href="/docs/code-generation/" className="next-step-card"><span>STEP 03 ↗</span><h3>Retrieve and generate code</h3><p>Ask questions using saved evidence, then let your selected model implement.</p></Link>
        </div>
      </section>
      <section className="page-section">
        <h2>Verify your download.</h2>
        <p>Both release archives are included directly in this static website build. Compare the downloaded archive&apos;s SHA-256 against the values below if you need to verify file integrity.</p>
        <CopyCode code={manifest.files.map(file => `${file.filename}\nSHA-256  ${file.sha256}`).join('\n\n')} title="release checksums"/>
        <div className="notice warn" style={{marginTop:24}}><strong>Important:</strong> The public website is documentation and distribution only. It does not access your local project data, host a shared database, or run your MCP server. The runtime must be running locally for the extension and MCP tools to work.</div>
      </section>
    </div>
  </>;
}
