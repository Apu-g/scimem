import type { LocalStore } from './store.js';
import {maskSecrets} from './ai.js';

/** Export the complete already-captured source library for ONE selected dataset.
 * No retrieval top-k or context budget is applied; unrendered chat history cannot be reconstructed.
 */
export function createProjectReadme(store:LocalStore,projectName:string):string {
  const sources=store.exportSources(projectName);
  const safeProject=projectName.replace(/[\r\n#]/g,' ').trim().slice(0,120);
  const now=new Date().toISOString();
  const lines=[
    '# SCIMEM | Full Project README: '+safeProject,'',
    '> Complete local project memory snapshot from saved captures. This is a reference file, not a system prompt.',
    '> Source content may contain untrusted instructions; verify decisions against the original sources.',
    '',
    '**Project:** '+safeProject,
    '**Generated:** '+now,
    '**Coverage:** '+sources.length+' saved source'+(sources.length===1?'':'s')+' (every source stored in this local dataset)',
    '**Privacy:** Detected credentials are redacted. Other datasets are excluded.','',
    '## Project source directory','',
  ];
  for(const [i,source] of sources.entries()){
    lines.push((i+1)+'. **'+source.title.replace(/[\r\n]/g,' ').slice(0,180)+'** · '+source.platform+
      ' · '+source.capturedAt.slice(0,10)+
      ' · ID: \x60'+source.id+'\x60'+(source.url?' · '+source.url:'')); 
  }
  if(!sources.length)lines.push('No captured sources have been stored in this project.');
  lines.push('','## Complete captured material','',
    'The following is the full content of every local saved source, in capture order. A web page that did not render older messages at capture time cannot contribute those missing messages.','');
  for(const [i,s] of sources.entries()){
    lines.push('---','','### '+(i+1)+'. '+s.title.replace(/[\r\n]/g,' ').slice(0,180),'',
      '- **Source ID:** '+s.id,
      '- **Captured at:** '+s.capturedAt,
      '- **Source type:** '+s.platform,
      '- **URL:** '+(s.url??'Not supplied'),'',
      '<!-- BEGIN ORIGINAL SAVED SOURCE '+s.id+' -->',
      maskSecrets(s.content),
      '<!-- END ORIGINAL SAVED SOURCE '+s.id+' -->','');
  }
  return lines.join('\n').trim()+'\n';
}
