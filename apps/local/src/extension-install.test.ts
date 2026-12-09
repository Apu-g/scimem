import {describe,it,expect} from 'vitest';
import {mkdtempSync,writeFileSync,mkdirSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {installUnpackedExtension,refreshUnpackedExtension} from './extension-install.js';

describe('stable unpacked Chrome extension updates',()=>{
  it('updates the same Chrome-loaded directory without changing its ID, project data or pairing records',()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-stable-extension-'));
    const source=join(home,'bundled'),dest=join(home,'Chrome-Scimem-Local');
    mkdirSync(source,{recursive:true});
    writeFileSync(join(source,'manifest.json'),JSON.stringify({name:'SCIMEM Local',manifest_version:3,version:'0.3.0'}));
    writeFileSync(join(source,'background.js'),'old build');
    mkdirSync(dest);
    writeFileSync(join(dest,'existing-user-note.txt'),'preserve');
    try{
      const initial=installUnpackedExtension(source,dest,home);
      expect(initial.path).toBe(dest);
      expect(readFileSync(join(dest,'background.js'),'utf8')).toBe('old build');
      writeFileSync(join(source,'background.js'),'new build');
      expect(refreshUnpackedExtension(source,home)?.updated).toBe(true);
      expect(readFileSync(join(dest,'background.js'),'utf8')).toBe('new build');
      expect(readFileSync(join(dest,'existing-user-note.txt'),'utf8')).toBe('preserve');
      expect(refreshUnpackedExtension(source,home)?.updated).toBe(false);
    }finally{rmSync(home,{recursive:true,force:true});}
  });
  it('refuses to replace an unrelated extension and rejects a symlink target',()=>{
    const home=mkdtempSync(join(tmpdir(),'scimem-unsafe-extension-'));
    const source=join(home,'source'),dest=join(home,'target');
    mkdirSync(source);mkdirSync(dest);
    writeFileSync(join(source,'manifest.json'),JSON.stringify({name:'SCIMEM Local',manifest_version:3}));
    writeFileSync(join(dest,'manifest.json'),JSON.stringify({name:'Unrelated app',manifest_version:3}));
    try{
      expect(()=>installUnpackedExtension(source,dest,home)).toThrow(/unrelated/i);
      rmSync(dest,{recursive:true,force:true});
      symlinkSync(source,dest);
      expect(()=>installUnpackedExtension(source,dest,home)).toThrow(/symbolic/i);
    }finally{rmSync(home,{recursive:true,force:true});}
  });
});
