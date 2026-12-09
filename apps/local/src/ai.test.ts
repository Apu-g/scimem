import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { embedWithNvidia, maskSecrets } from './ai.js';

const env=process.env;
beforeEach(()=>{
  process.env={...env,NVIDIA_API_KEY:'fake-nvidia',NVIDIA_EMBED_MODEL:'test-nvidia'};
});
afterEach(()=>{vi.unstubAllGlobals();process.env=env;});

describe('optional remote NVIDIA embedding adapter',()=>{
  it('masks token-like secrets without dropping negations',()=>{
    const value=maskSecrets('Never expose sk-abcdefghijklmnopqrstuvwxyz12345 and nvapi-abcdefghijklmnopqrstuvwxyz12345 in output.');
    expect(value).toContain('Never');
    expect(value).not.toContain('abcdefghijklmnopqrstuvwxyz12345');
    expect(value).toContain('[SECRET]');
  });
  it('sends correct NVIDIA input_type and validates vectors',async()=>{
    const request=vi.fn(async(_url:string,options:{body:string})=>{
      const body=JSON.parse(options.body) as {input_type:string;input:string[]};
      expect(body.input_type).toBe('passage');
      expect(body.input[0]).not.toContain('sk-abcdefghijklmnopqrstuvwxyz12345');
      return {ok:true,json:async()=>({data:[{index:0,embedding:[.3,.4,.5]}]})};
    });
    vi.stubGlobal('fetch',request);
    const result=await embedWithNvidia(['test sk-abcdefghijklmnopqrstuvwxyz12345'],'passage');
    expect(result.dimensions).toBe(3);
    expect(result.vectors[0]).toEqual([.3,.4,.5]);
    expect(request).toHaveBeenCalledTimes(1);
  });
;
});