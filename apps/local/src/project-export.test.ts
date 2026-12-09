import {describe,it,expect} from 'vitest';
import {LocalStore} from './store.js';
import {createProjectReadme} from './project-export.js';
import {askMemory} from './workflow.js';

describe('two purpose-built Scimem context exports',()=>{
  it('builds a full project README containing ALL stored sources, not only selected search matches',()=>{
    const store=new LocalStore(':memory:');
    try{
      const first=store.capture({project:'arkeye',title:'Early concept',content:'Project prototype notes: original meeting decisions and constraints.',url:'https://example.com/meeting'});
      const second=store.capture({project:'arkeye',title:'Hitodama evidence',content:'Hitodama is a voice application with an animated companion.',url:'https://example.com/hitodama'});
      store.capture({project:'scimem_test',title:'Private other dataset',content:'OTHER_PROJECT_SHOULD_NOT_LEAK'});
      const readme=createProjectReadme(store,'arkeye');
      expect(readme).toContain('Early concept');
      expect(readme).toContain('Hitodama evidence');
      expect(readme).toContain(first.id);
      expect(readme).toContain(second.id);
      expect(readme).toContain('original meeting decisions');
      expect(readme).not.toContain('OTHER_PROJECT_SHOULD_NOT_LEAK');
      expect(readme).toContain('## Complete captured material');
      expect(readme).toContain('2 saved source');
    }finally{store.close();}
  });
  it('keeps the compressed handoff small while the original full-source export stays intact',async()=>{
    const store=new LocalStore(':memory:');
    try{
      const conversation='Hitodama is a voice AI app. '+'Background details '.repeat(5000)+'IMPORTANT_LAST_MESSAGE';
      store.capture({project:'arkeye',title:'Large chat',content:conversation});
      const result=await askMemory(store,{project:'arkeye',question:'What is Hitodama?',budget:900,
        responseMode:'evidence',allowRemoteAnswer:false,enhanceHandoff:false});
      expect(result.compactHandoffMarkdown).toContain('Hitodama');
      expect(result.compactHandoffMarkdown.length).toBeLessThan(9000);
      expect(result.compactHandoffMarkdown).not.toContain('IMPORTANT_LAST_MESSAGE');
      expect(result.handoffMarkdown).toContain('IMPORTANT_LAST_MESSAGE'); // backwards-compatible full selected sources
      expect(result.compactHandoffMarkdown).toContain('Source ID:');
    }finally{store.close();}
  });
});
