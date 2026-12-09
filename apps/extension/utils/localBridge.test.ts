import {afterEach,describe,expect,it,vi} from 'vitest';
import {localApiRequest,LocalPairingExpiredError,clearRejectedPairing,LOCAL_TOKEN_KEY,LOCAL_PROJECT_KEY,LOCAL_INSTALLATION_ID_KEY,loadOrCreateInstallationId} from './localBridge.js';

afterEach(()=>vi.unstubAllGlobals());
describe('extension local authorization recovery',()=>{
  it('classifies a stale captured-page 401 as expired pairing rather than a generic capture failure',async()=>{
    const fetchMock=vi.fn(async()=>({
      ok:false,status:401,
      json:async()=>({error:'Local authorization required',code:'extension_pairing_required'}),
    }));
    vi.stubGlobal('fetch',fetchMock);
    await expect(localApiRequest('http://127.0.0.1:4318','capture','obsolete-extension-token','abcdefghijklmnopabcdefghijklmnop',{project:'arkeye'}))
      .rejects.toBeInstanceOf(LocalPairingExpiredError);
    const args=fetchMock.mock.calls[0] as unknown as [string,RequestInit];
    expect(args[1].headers).toMatchObject({
      Authorization:'Bearer obsolete-extension-token','X-SCIMEM-Extension-ID':'abcdefghijklmnopabcdefghijklmnop',
    });
  });
  it('clears only rejected extension auth, preserving the selected dataset and all other settings',async()=>{
    const local:Record<string,string>={[LOCAL_TOKEN_KEY]:'stale-secret',[LOCAL_PROJECT_KEY]:'arkeye',other:'keep'};
    const storage={remove:vi.fn(async(key:string)=>{delete local[key];})};
    await clearRejectedPairing(storage);
    expect(local).toEqual({[LOCAL_PROJECT_KEY]:'arkeye',other:'keep'});
    expect(storage.remove).toHaveBeenCalledExactlyOnceWith(LOCAL_TOKEN_KEY);
  });
  it('generates one persistent installation ID even under concurrent React StrictMode initialization',async()=>{
    const local:Record<string,string>={};
    const storage={
      get:vi.fn(async()=>({})),
      set:vi.fn(async(values:Record<string,string>)=>{Object.assign(local,values);}),
    };
    const ids=await Promise.all([loadOrCreateInstallationId(storage),loadOrCreateInstallationId(storage)]);
    expect(ids[0]).toBe(ids[1]);
    expect(local[LOCAL_INSTALLATION_ID_KEY]).toBe(ids[0]);
    expect(storage.set).toHaveBeenCalledTimes(1);
  });
  it('sends a stable profile ID alongside the authorized capture token',async()=>{
    const fetchMock=vi.fn(async()=>({ok:true,status:200,json:async()=>({ok:true})}));
    vi.stubGlobal('fetch',fetchMock);
    const installationId='2cb20cf8-6906-4c5e-a2cb-591c147b642a';
    await localApiRequest('http://127.0.0.1:4318','capture','token','abcdefghijklmnopabcdefghijklmnop',{title:'test'},installationId);
    expect((fetchMock.mock.calls[0] as unknown as [string,RequestInit])[1].headers)
      .toMatchObject({'X-SCIMEM-Installation-ID':installationId});
  });
  it('recovers from a 403 unpaired extension without repeatedly retrying capture',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:false,status:403,
      json:async()=>({error:'Extension must be paired',code:'extension_pairing_required'})})));
    await expect(localApiRequest('http://127.0.0.1:4318','capture','rejected',
      'abcdefghijklmnopabcdefghijklmnop',{project:'arkeye'})).rejects.toBeInstanceOf(LocalPairingExpiredError);
  });
  it('does not erase a newer successful pairing because an older request returned 401 late',async()=>{
    const values:Record<string,string>={[LOCAL_TOKEN_KEY]:'fresh-secret',[LOCAL_PROJECT_KEY]:'arkeye'};
    const storage={
      get:vi.fn(async(key:string)=>({[key]:values[key]})),
      remove:vi.fn(async(key:string)=>{delete values[key]}),
    };
    expect(await clearRejectedPairing(storage,'old-secret')).toBe(false);
    expect(values[LOCAL_TOKEN_KEY]).toBe('fresh-secret');
    expect(storage.remove).not.toHaveBeenCalled();
    expect(await clearRejectedPairing(storage,'fresh-secret')).toBe(true);
    expect(values).toEqual({[LOCAL_PROJECT_KEY]:'arkeye'});
  });
  it('maps generic 401 into explicit pairing repair even when server omits a newer error code',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:false,status:401,
      json:async()=>({error:'Local authorization required'})})));
    await expect(localApiRequest('http://127.0.0.1:4318','capture','invalid',
      'abcdefghijklmnopabcdefghijklmnop',{}))
      .rejects.toThrow(/new Extension pairing code/i);
  });
  it('does not treat a stopped local server or other HTTP errors as expired credentials',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>{throw new Error('Failed to fetch')}));
    await expect(localApiRequest('http://127.0.0.1:4318','projects','saved','abcdefghijklmnopabcdefghijklmnop'))
      .rejects.toThrow('Failed to fetch');
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:false,status:503,json:async()=>({error:'Service unavailable'})})));
    await expect(localApiRequest('http://127.0.0.1:4318','capture','saved','abcdefghijklmnopabcdefghijklmnop',{}))
      .rejects.toThrow('Service unavailable');
  });
  it('receives successful capture metadata with the same bearer auth and extension ID after pairing',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,status:200,json:async()=>({sourceId:'source-123',project:'arkeye'})})));
    const result=await localApiRequest<{sourceId:string;project:string}>('http://127.0.0.1:4318','capture','valid-token','abcdefghijklmnopabcdefghijklmnop',{title:'saved'});
    expect(result).toEqual({sourceId:'source-123',project:'arkeye'});
  });
});
