import { describe, expect, it } from 'vitest';
import { contextFilename, setContextDragData } from './drag';

function fakeDataTransfer() {
  const strings: Record<string, string> = {};
  const files: File[] = [];
  const dt = {
    strings,
    files,
    effectAllowed: 'none',
    setData: (type: string, value: string) => {
      strings[type] = value;
    },
    getData: (type: string) => strings[type] ?? '',
    items: {
      add: (file: File) => {
        files.push(file);
      },
    },
  };
  return dt as unknown as DataTransfer & typeof dt;
}

describe('distinct portable handoff file names',()=>{
  it('names a compressed brief and a complete README without altering the actual text',async()=>{
    const dt=fakeDataTransfer();
    const all='# Entire project README\n'+('Saved context and conversation line.\n'.repeat(250))+'FINAL_SOURCE_ENTRY';
    setContextDragData(dt,all,'arkeye','full');
    expect(dt.files[0]?.name).toBe('scimem-arkeye-full-project-readme.md');
    expect(await dt.files[0]!.text()).toBe(all);
    expect(dt.getData('text/plain')).toContain('FINAL_SOURCE_ENTRY');
    expect(contextFilename('arkeye','compressed')).toBe('scimem-arkeye-compressed-handoff.md');
  });
});

describe('contextFilename', () => {
  it('slugs the project name', () => {
    expect(contextFilename('My Project!')).toBe('scimem-my-project.md');
    expect(contextFilename('  ')).toBe('scimem-project.md');
  });
});

describe('full-source handoff drag payload',()=>{
  it('attaches all original source bytes even when the card shows only a short preview',async()=>{
    const transcript='## Complete captured source transcripts\n'+
      ('Earlier full conversation message, never trim.\n'.repeat(550))+
      'UNIQUE_CONTEXT_AT_THE_END';
    const dt=fakeDataTransfer();
    setContextDragData(dt,transcript,'arkeye');
    expect(dt.getData('text/plain')).toContain('UNIQUE_CONTEXT_AT_THE_END');
    expect(dt.files).toHaveLength(1);
    expect(await dt.files[0]!.text()).toBe(transcript);
    expect(decodeURIComponent(dt.getData('DownloadURL'))).toContain('UNIQUE_CONTEXT_AT_THE_END');
  });
});

describe('setContextDragData', () => {
  it('carries the same bytes as text, html and a .md file', async () => {
    const dt = fakeDataTransfer();
    setContextDragData(dt, '# hi <b>', 'demo');

    expect(dt.getData('text/plain')).toBe('# hi <b>');
    expect(dt.getData('text/html')).toContain('&lt;b&gt;');
    expect(dt.getData('DownloadURL')).toContain('text/markdown:scimem-demo.md:data:text/markdown');
    expect(dt.effectAllowed).toBe('copy');

    const file = dt.files[0]!;
    expect(file.name).toBe('scimem-demo.md');
    expect(file.type).toBe('text/markdown');
    expect(await file.text()).toBe('# hi <b>');
  });
});
