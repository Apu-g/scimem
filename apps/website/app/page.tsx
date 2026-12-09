import Link from 'next/link';
import { AgentTabs } from '@/components/agent-tabs';
import { Arrow, Check } from '@/components/brand';

const features = [
  { symbol: '↗', title: 'Capture the real work', description: 'Save readable webpages, research, project notes and coding decisions with their original sources.' },
  { symbol: '⌕', title: 'Find the right evidence', description: 'Project-scoped SQLite FTS5 retrieval, with optional semantic search when you need it.' },
  { symbol: '⌘', title: 'Built for your agents', description: 'Use one MCP memory server from OpenCode, Codex, Claude Code and other compatible tools.' },
  { symbol: '⇥', title: 'Carry context forward', description: 'Export a compact, cited Markdown handoff or the full captured project archive.' },
];

const steps = [
  { n: '01', title: 'Install once', body: 'Download the local runtime and start the dashboard. No hosted account required.' },
  { n: '02', title: 'Capture knowledge', body: 'Save a page with the Chrome extension, or capture files from the terminal.' },
  { n: '03', title: 'Connect your agent', body: 'Pair OpenCode, Codex or Claude Code with a one-time MCP code.' },
  { n: '04', title: 'Ask with context', body: 'Retrieve relevant project evidence and let your existing model do the work.' },
];

export default function Home() {
  return <>
    <section className="hero" aria-labelledby="hero-heading">
      <div className="hero-grid container">
        <div className="hero-copy">
          <div className="hero-tag"><span className="pulse-dot"/> THE MEMORY LAYER FOR AI DEVELOPMENT</div>
          <h1 id="hero-heading">Your project<br/><span>remembers.</span><br/>Even when AI<br/>doesn&apos;t.</h1>
          <p className="hero-description">Your research, decisions and code context shouldn&apos;t disappear when you switch AI tools. Capture once. Retrieve from anywhere you work.</p>
          <div className="hero-actions">
            <Link href="/download/" className="button button-solid button-lg">Get SCIMEM free <Arrow diagonal/></Link>
            <Link href="/#how-it-works" className="button button-outline button-lg">See how it works <Arrow/></Link>
          </div>
          <div className="hero-facts"><span><Check/> Local-first SQLite</span><span><Check/> MCP-powered</span><span><Check/> No account needed</span></div>
        </div>
        <div className="hero-visual" aria-label="Illustration of SCIMEM retrieving captured context for an AI coding agent">
          <div className="hero-visual-grid" aria-hidden="true"/>
          <div className="visual-orbit orbit-one" aria-hidden="true"/><div className="visual-orbit orbit-two" aria-hidden="true"/>
          <div className="floating-source floating-source-left"><span className="source-icon">◈</span><div><strong>Web research</strong><small>Source captured</small></div><span className="source-check">✓</span></div>
          <div className="floating-source floating-source-right"><span className="source-icon">⌘</span><div><strong>AI agent</strong><small>Context connected</small></div><span className="source-check">✓</span></div>
          <div className="demo-window">
            <div className="demo-top"><span className="demo-dots"><i/><i/><i/></span><span>SCIMEM / project-memory</span><span className="demo-live"><span/> LIVE</span></div>
            <div className="demo-inner">
              <div className="demo-project"><span className="tiny-square"/> my-project <span className="demo-project-pill">connected</span></div>
              <div className="demo-question"><span className="terminal-caret">❯</span> What did we decide about auth?</div>
              <div className="demo-tool"><span className="tool-indicator">↳</span><span>scimem_get_context</span><span className="tool-success">✓ evidence found</span></div>
              <div className="demo-answer"><span className="answer-rail"/><div><div className="demo-answer-label">RETRIEVED MEMORY</div><p>Use one-time pairing codes and project-scoped MCP credentials. Keep the memory engine local.</p><div className="demo-citation"><span>↗</span> architecture-notes.md <span className="cite-number">[1]</span></div></div></div>
              <div className="demo-footer"><span className="small-dot"/> Source cited · Ready for your model</div>
            </div>
          </div>
          <div className="visual-note">one memory, many models <span>↗</span></div>
        </div>
      </div>
      <div className="hero-bottom-line container"><span>THE CONTEXT SURVIVES THE CONVERSATION</span><span>SCROLL TO EXPLORE <span className="down-arrow">↓</span></span></div>
    </section>

    <section className="proof-strip" aria-label="SCIMEM technology"><div className="container proof-inner"><span>Built on the tools you trust</span><div><strong>SQLite</strong><strong>FTS5</strong><strong>MCP</strong><strong>OpenCode</strong><strong>Codex</strong><strong>Claude Code</strong></div></div></section>

    <section id="why" className="section section-problem"><div className="container">
      <div className="section-intro two-col-intro"><div><span className="section-kicker">THE PROBLEM</span><h2>Every new chat.<br/>The same old <span className="text-accent">explanation.</span></h2></div><p>One model knows your architecture. Another knows the bug you fixed. The next one knows neither. SCIMEM puts project knowledge in a place that doesn&apos;t belong to any single chat.</p></div>
      <div className="problem-grid">
        <div className="problem-card before-card"><div className="card-topline"><span className="status-ring red-ring"/> WITHOUT SCIMEM <span>01 / fragmented</span></div><div className="message-bubble">Can you help me continue the auth implementation?</div><div className="message-bubble muted-bubble">I don&apos;t have context from your previous conversation. Could you explain your architecture?</div><div className="problem-card-footer"><span>↻</span> Explain everything. Again.</div></div>
        <div className="problem-card after-card"><div className="card-topline"><span className="status-ring green-ring"/> WITH SCIMEM <span>02 / connected</span></div><div className="message-bubble">Continue our auth implementation using saved context.</div><div className="context-found"><span className="context-check"><Check/></span><div><strong>Project memory retrieved</strong><small>Relevant sources found and cited</small></div><span>↗</span></div><div className="problem-card-footer green-footer"><span>✓</span> Pick up where you left off.</div></div>
      </div>
    </div></section>

    <section id="how-it-works" className="section section-how"><div className="container">
      <div className="section-heading"><span className="section-kicker">THE WORKFLOW</span><h2>From captured knowledge<br/>to <span className="text-accent">usable context.</span></h2><p>Four steps. One persistent memory layer. Your model stays your model.</p></div>
      <div className="steps-grid">{steps.map((step, i) => <div className="step" key={step.n}><div className="step-num"><span>{step.n}</span>{i < steps.length - 1 && <span className="step-connector" aria-hidden="true"/>}</div><h3>{step.title}</h3><p>{step.body}</p></div>)}</div>
      <div className="how-note"><span className="note-symbol">i</span> SCIMEM runs on your computer. The public website only distributes the software and documentation.</div>
    </div></section>

    <section className="section section-features"><div className="container">
      <div className="section-heading section-heading-left"><span className="section-kicker">CAPABILITIES</span><h2>Less re-explaining.<br/><span className="text-accent">More building.</span></h2></div>
      <div className="feature-grid">{features.map((feature, i) => <article className="feature" key={feature.title}><div className="feature-icon">{feature.symbol}</div><span className="feature-index">0{i + 1}</span><h3>{feature.title}</h3><p>{feature.description}</p></article>)}</div>
    </div></section>

    <section className="section section-agents"><div className="container agent-layout">
      <div className="agent-copy"><span className="section-kicker">AGENT INTEGRATIONS</span><h2>Keep your agent.<br/><span className="text-accent">Bring your memory.</span></h2><p>SCIMEM doesn&apos;t replace the model you already use. It gives your coding tools a common, source-cited memory through MCP.</p><ul className="clean-list"><li><Check/> Native automatic recall in OpenCode</li><li><Check/> MCP tools for Codex and Claude Code</li><li><Check/> Project-scoped access and citations</li></ul><Link href="/docs/" className="text-link">Explore all setup guides <Arrow/></Link></div>
      <AgentTabs/>
    </div></section>

    <section className="section section-code"><div className="container code-layout">
      <div className="code-visual"><div className="code-visual-top"><span>EXAMPLE WORKFLOW</span><span>context → code</span></div><div className="code-visual-content"><div className="code-line"><span className="code-prompt-symbol">❯</span> Generate an auth handler using our saved decisions.</div><div className="code-visual-divider"/><div className="code-retrieval"><span className="code-retrieval-check">✓</span> scimem_get_context <small>3 cited passages</small></div><div className="code-source"><span>1</span> project-auth.md <small>pairing and access scope</small></div><div className="code-source"><span>2</span> decisions.md <small>token validation</small></div><div className="code-source"><span>3</span> api-notes.md <small>error handling</small></div><div className="code-visual-divider"/><div className="code-result"><span>✓</span> Evidence supplied to your coding agent</div></div></div>
      <div className="code-copy"><span className="section-kicker">CONTEXT-AWARE CODE</span><h2>Build from what<br/>you <span className="text-accent">already know.</span></h2><p>Capture the architecture decision today. Retrieve it when you write the feature next week. Your coding agent still inspects your repository and generates the code; SCIMEM supplies the missing historical context.</p><Link href="/docs/code-generation/" className="button button-outline">See the coding workflow <Arrow/></Link></div>
    </div></section>

    <section className="section section-cta"><div className="container cta-panel"><div className="cta-pattern" aria-hidden="true"/><span className="section-kicker">READY WHEN YOU ARE</span><h2>Stop losing context.<br/><span>Start keeping momentum.</span></h2><p>One local install. A shared memory for your research, decisions and AI coding workflows.</p><div className="cta-actions"><Link href="/download/" className="button button-dark button-lg">Download SCIMEM <Arrow diagonal/></Link><Link href="/docs/install/" className="button button-light-outline button-lg">Read installation guide <Arrow/></Link></div><div className="cta-foot">Node.js 26+ · Chrome/Chromium for capture · Local-first by default</div></div></section>
  </>;
}
