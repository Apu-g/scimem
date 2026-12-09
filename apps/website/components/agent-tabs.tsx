'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CopyCode } from './copy-code';

const agents = [
  { id: 'opencode', name: 'OpenCode', code: 'scimem connect opencode\n# Restart OpenCode, then inside OpenCode:\n/scimem connect my-project\n/scimem status', note: 'Native automatic context retrieval before each new question.' },
  { id: 'codex', name: 'Codex', code: 'scimem connect codex\n# Restart Codex, then ask it to call:\nscimem_connect(project="my-project")\nscimem_get_context(question="Our API decisions")', note: 'Use MCP tools to retrieve evidence before generating code.' },
  { id: 'claude', name: 'Claude Code', code: 'scimem connect claude\n# Restart Claude Code, then ask it to call:\nscimem_connect(project="my-project")\nscimem_get_context(question="Our API decisions")', note: 'Pair once, then access your selected project through MCP.' },
] as const;

export function AgentTabs() {
  const [active, setActive] = useState<(typeof agents)[number]['id']>('opencode');
  const selected = agents.find(agent => agent.id === active) ?? agents[0];
  return <div className="agent-console">
    <div className="agent-tabs" role="tablist" aria-label="AI agent setup">
      {agents.map(agent => <button key={agent.id} id={`agent-tab-${agent.id}`} role="tab" aria-controls="agent-panel" aria-selected={active === agent.id} className={active === agent.id ? 'active' : ''} onClick={() => setActive(agent.id)} type="button">{agent.name}</button>)}
    </div>
    <div id="agent-panel" role="tabpanel" aria-labelledby={`agent-tab-${active}`}>
      <CopyCode code={selected.code} title={`${selected.name.toLowerCase().replaceAll(' ', '-')}-setup`}/>
      <div className="agent-tab-foot"><p>{selected.note}</p><Link href={`/docs/${selected.id}/`}>Full setup guide ↗</Link></div>
    </div>
  </div>;
}
