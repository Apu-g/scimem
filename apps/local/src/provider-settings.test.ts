import { describe, expect, it } from 'vitest';
import { mkdtempSync, lstatSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { getProviderKey, setProviderKey, providerStatuses, providerModel } from './provider-settings.js';

describe('local provider configuration', () => {
  it('defaults to the currently working NVIDIA Nemotron 3.5 embedding model',()=>{
    const previous=process.env.NVIDIA_EMBED_MODEL;
    delete process.env.NVIDIA_EMBED_MODEL;
    try{expect(providerModel('nvidia')).toBe('nvidia/nemotron-3.5-embed-1b');}
    finally{if(previous!==undefined)process.env.NVIDIA_EMBED_MODEL=previous;}
  });
  it('stores provider keys owner-only and never returns them in status', () => {
    const home=mkdtempSync(join(tmpdir(),'scimem-keys-'));
    const previous=process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    try {
      setProviderKey('groq','gsk_test_sample_key_123456789',home);
      const path=join(home,'providers.json');
      expect(lstatSync(path).mode & 0o777).toBe(0o600);
      expect(getProviderKey('groq',home)).toBe('gsk_test_sample_key_123456789');
      const statuses=providerStatuses(home);
      expect(statuses.groq.configured).toBe(true);
      expect(JSON.stringify(statuses)).not.toContain('gsk_test_sample_key_123456789');
      expect(readFileSync(path,'utf8')).toContain('gsk_test_sample_key_123456789');
      setProviderKey('groq',null,home);
      expect(getProviderKey('groq',home)).toBeNull();
    } finally {
      if(previous!==undefined)process.env.GROQ_API_KEY=previous;
      rmSync(home,{recursive:true,force:true});
    }
  });
});
