import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { LocalStore } from './store.js';
import { makeScimemMcp } from './mcp.js';

describe('SCIMEM MCP tools, workspace capture and slash prompts', () => {
  it('shares one database for project binding, workspace capture, search, citations and session saves', async () => {
    const root = mkdtempSync(join(tmpdir(), 'scimem-mcp-workspace-'));
    mkdirSync(join(root, 'src'), { recursive: true });
    writeFileSync(join(root, 'README.md'), '# Nilo\nNilo is a local-first AI study application. Keep OCR and voice modules independent.');
    writeFileSync(join(root, 'src', 'architecture.ts'), 'export const decision = "SQLite FTS5 stores searchable project evidence";');
    const store = new LocalStore(':memory:');
    const server = makeScimemMcp(store, { workspaceRoot: root });
    const client = new Client({ name: 'scimem-test', version: '0.3.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      const listed = await client.listTools();
      const names = listed.tools.map(tool => tool.name);
      expect(names).toContain('scimem_capture');
      expect(names).toContain('scimem_capture_workspace');
      expect(names).toContain('scimem_get_context');
      expect(names).toContain('scimem_answer_saved');
      expect(names).toContain('scimem_source_read');
      expect(names).toContain('scimem_project_init');
      expect(names).toContain('scimem_search_all');
      expect(names).toContain('scimem_source_locate');
      expect(names).toContain('scimem_source_copy');

      const ambiguous = await client.callTool({ name: 'scimem_project_init', arguments: { project: 'this' } });
      expect(ambiguous.isError).toBe(true);
      const bound = await client.callTool({ name: 'scimem_project_init', arguments: { project: 'Nilo' } });
      expect(bound.isError).not.toBe(true);
      expect(JSON.stringify(bound.content)).toContain('Nilo');

      const workspace = await client.callTool({ name: 'scimem_capture_workspace', arguments: {} });
      expect(workspace.isError).not.toBe(true);
      expect(JSON.stringify(workspace.content)).toContain('README.md');
      expect(JSON.stringify(workspace.content)).toContain('filesCaptured');

      store.capture({ project: 'Browser Research', title: 'Cross-project research', content: 'A distributed cache coordinates state across multiple services and workspaces.' });
      const globalHits = await client.callTool({
        name: 'scimem_search_all', arguments: { question: 'distributed cache coordinates state', limit: 10 },
      });
      expect(globalHits.isError).not.toBe(true);
      expect(JSON.stringify(globalHits.content)).toContain('Browser Research');
      expect(JSON.stringify(globalHits.content)).toContain('Cross-project research');

      const asked = await client.callTool({
        name: 'scimem_get_context',
        arguments: { question: 'What does Nilo use for searchable project evidence?', budget: 400 },
      });
      expect(asked.isError).not.toBe(true);
      expect(JSON.stringify(asked.content)).toContain('SQLite FTS5');
      expect(JSON.stringify(asked.content)).toContain('[1]');

      const saved = await client.callTool({
        name: 'scimem_capture',
        arguments: {
          title: 'Session summary',
          content: 'We kept the OCR and voice modules independent and added a cited workspace memory layer.',
        },
      });
      expect(saved.isError).not.toBe(true);
      expect(JSON.stringify(saved.content)).toContain('sourceId');
      expect(JSON.parse((saved.content as Array<{text:string}>)[0]!.text).project).toBe('Nilo');

      const missingRecord=store.capture({project:'this',title:'Saved in wrong project',content:'This belongs in Nilo instead.'});
      const located=await client.callTool({name:'scimem_source_locate',arguments:{sourceId:missingRecord.id}});
      expect(JSON.parse((located.content as Array<{text:string}>)[0]!.text).project).toBe('this');
      const copied=await client.callTool({name:'scimem_source_copy',arguments:{sourceId:missingRecord.id,project:'Nilo'}});
      expect(copied.isError).not.toBe(true);
      expect(store.trace('Nilo').some(item=>item.title==='Saved in wrong project')).toBe(true);
      expect(store.readSource('this',missingRecord.id)).not.toBeNull();

      const trace = await client.callTool({ name: 'scimem_trace', arguments: { limit: 10 } });
      expect(trace.isError).not.toBe(true);
      const traceText = JSON.stringify(trace.content);
      expect(traceText).toContain('Workspace snapshot');
      expect(traceText).toContain('Session summary');
      const fullSource = await client.callTool({
        name: 'scimem_source_read',
        arguments: { sourceId: store.trace('Nilo').find(item => item.content.includes('SQLite FTS5'))!.id, maxCharacters: 5_000 },
      });
      expect(fullSource.isError).not.toBe(true);
      expect(JSON.stringify(fullSource.content)).toContain('SQLite FTS5');

      const prompts = await client.listPrompts();
      const promptNames = prompts.prompts.map(prompt => prompt.name);
      expect(promptNames).toContain('ask_memory');
      expect(promptNames).toContain('study');
      expect(promptNames).toContain('before_coding');
      expect(promptNames).toContain('save_session');
      expect(promptNames).toContain('research_synthesis');
      expect(promptNames).toContain('correlate_projects');
      const askMemory = await client.getPrompt({ name: 'ask_memory', arguments: { question: 'What did we decide about the database?' } });
      const askMemoryText = JSON.stringify(askMemory.messages);
      expect(askMemoryText).toContain('scimem_answer_saved');
      expect(askMemoryText).toContain('selected model');
      expect(askMemoryText.length).toBeLessThan(430);
      expect(askMemoryText).not.toContain('scimem_source_read');
      expect(askMemoryText).not.toContain('call Groq');
      expect(askMemoryText).not.toContain('OpenRouter answer');
      const study = await client.getPrompt({ name: 'study', arguments: { topic: 'OCR architecture' } });
      expect(JSON.stringify(study.messages)).toContain('scimem_search');
      expect(JSON.stringify(study.messages)).toContain('original source URLs');
      const correlate = await client.getPrompt({ name: 'correlate_projects', arguments: { question: 'How does the research relate to the implementation?' } });
      expect(JSON.stringify(correlate.messages)).toContain('scimem_search_all');
      expect(JSON.stringify(correlate.messages)).toContain('Group evidence by project');
    } finally {
      await client.close();
      await server.close();
      store.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
