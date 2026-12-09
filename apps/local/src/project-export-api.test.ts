import {describe,it,expect} from 'vitest';
import {LocalStore} from './store.js';
import {createLocalServer} from './server.js';
describe('full project README route',()=>{
  it('requires authorization and returns only the selected dataset without rewriting its data',async()=>{
    const store=new LocalStore(':memory:');
    const source=store.capture({project:'arkeye',title:'Architecture',content:'Early milestone and roadmap.'});
    store.capture({project:'opencv',title:'Unrelated',content:'PRIVATE_OTHER_PROJECT_SOURCE'});
    const server=createLocalServer(store,'test-token');
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const addr=server.address();
    if(!addr||typeof addr==='string')throw Error('No local address');
    const url='http://127.0.0.1:'+addr.port+'/api/v1/export/project?project=arkeye';
    try{
      expect((await fetch(url)).status).toBe(401);
      const response=await fetch(url,{headers:{Authorization:'Bearer test-token'}});
      expect(response.status).toBe(200);
      const data=await response.json() as {markdown:string;bytes:number};
      expect(data.markdown).toContain('Early milestone and roadmap.');
      expect(data.markdown).toContain(source.id);
      expect(data.markdown).not.toContain('PRIVATE_OTHER_PROJECT_SOURCE');
      expect(data.bytes).toBe(Buffer.byteLength(data.markdown));
      expect((await fetch(url.replace('arkeye','unknown'),{headers:{Authorization:'Bearer test-token'}})).status).toBe(400);
    }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));store.close();}
  });
});
