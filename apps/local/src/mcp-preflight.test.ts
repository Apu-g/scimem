import {describe,it,expect} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LocalStore} from './store.js';
import {McpProjectSession} from './mcp-project-session.js';
import {recallViaMcpTool} from './mcp-preflight.js';

describe('Scimem automatic MCP preflight for native coding agents',()=>{
  it('invokes project-scoped MCP context tool and retrieves recently captured spelling variants without a second LLM',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-preflight-'));
    const store=new LocalStore(join(home,'memory.sqlite'));
    try {
      store.capture({project:'opencv',title:'Arkeye system outline',content:'Live Monitor and Inventory project architecture.'});
      new McpProjectSession(home,'opencode').connect(store,'opencv');
      // The article arrives AFTER the agent was connected; preflight must reread
      // the shared SQLite index rather than use a stale initial project snapshot.
      store.capture({project:'opencv',title:'Rajinikanth',url:'https://en.wikipedia.org/wiki/Rajinikanth',
        content:'Rajinikanth was born Shivaji Rao Gaikwad in 1950. He is an Indian actor active primarily in Tamil cinema. '+
          'His film career spans decades.'});
      const result=await recallViaMcpTool(store,'opencode','who is rajnikanth based on our project',home);
      expect(result.connected).toBe(true);
      expect(result.project).toBe('opencv');
      expect(result.grounding.status).toBe('evidence_available');
      expect(result.text).toContain('Shivaji Rao Gaikwad');
      expect(result.text).toContain('https://en.wikipedia.org/wiki/Rajinikanth');
      expect(result.text).not.toContain('Arkeye system outline');
      expect(result.toolCalled).toBe('scimem_get_context');
      expect(result.sourceCount).toBeGreaterThan(0);
    }finally{store.close();rmSync(home,{recursive:true,force:true});}
  });
  it('fails closed on unconnected client and never switches projects',async()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-preflight-'));
    const store=new LocalStore(':memory:');
    try{
      store.capture({project:'opencv',title:'Rajinikanth',content:'The Indian film actor.'});
      await expect(recallViaMcpTool(store,'opencode','Rajnikanth',home)).rejects.toThrow(/disconnected/i);
      new McpProjectSession(home,'opencode').connect(store,'opencv');
      const noEvidence=await recallViaMcpTool(store,'opencode','who is Neptune rocket?',home);
      expect(noEvidence.connected).toBe(true);
      expect(noEvidence.grounding.status).toBe('no_relevant_evidence');
      expect(noEvidence.sourceCount).toBe(0);
      expect(noEvidence.project).toBe('opencv');
    }finally{store.close();rmSync(home,{recursive:true,force:true});}
  });
});
