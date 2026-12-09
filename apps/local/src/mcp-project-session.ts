import {randomBytes} from 'node:crypto';
import {mkdirSync,existsSync,lstatSync,readFileSync,writeFileSync,renameSync,unlinkSync,chmodSync} from 'node:fs';
import {join} from 'node:path';
import type {LocalStore} from './store.js';
import {McpPairingManager} from './mcp-pairing.js';

type ActiveSession={version:1;client:string;projectId:string;project:string;connectedAt:string};

/** One durable active project per paired coding client, shared across its MCP subprocesses.
 * Local dashboard and extension capture into the same SQLite file but have separate authorization.
 */
export class McpProjectSession {
  private readonly path:string;
  private readonly client:string;
  constructor(home:string,client:string){
    if(!McpPairingManager.validClient(client))throw new Error('Invalid MCP client ID');
    this.client=client;
    const directory=join(home,'mcp-active-projects');
    mkdirSync(directory,{recursive:true,mode:0o700});
    chmodSync(directory,0o700);
    this.path=join(directory,client+'.json');
  }
  private load():ActiveSession|null {
    if(!existsSync(this.path))return null;
    if(!lstatSync(this.path).isFile())throw new Error('Invalid Scimem MCP project session file');
    chmodSync(this.path,0o600);
    const data:unknown=JSON.parse(readFileSync(this.path,'utf8'));
    if(!data||typeof data!=='object')throw new Error('Invalid Scimem MCP project session');
    const record=data as Partial<ActiveSession>;
    if(record.version!==1||record.client!==this.client||
      typeof record.project!=='string'||typeof record.projectId!=='string'||
      typeof record.connectedAt!=='string')throw new Error('Invalid Scimem MCP project session');
    return record as ActiveSession;
  }
  status(store:LocalStore){
    const record=this.load();
    if(!record)return {connected:false as const,client:this.client,project:null,projectId:null};
    const project=store.getProject(record.project);
    if(!project||project.id!==record.projectId)throw new Error('Bound Scimem project no longer exists; disconnect and reconnect');
    return {connected:true as const,client:this.client,project:project.name,projectId:project.id,connectedAt:record.connectedAt};
  }
  requireProject(store:LocalStore,requested?:string):string {
    const session=this.status(store);
    if(!session.connected||!session.project)throw new Error('Scimem is disconnected. Use /scimem connect <project> or call scimem_connect first.');
    if(requested&&requested.trim().toLowerCase()!==session.project.toLowerCase())
      throw new Error('Scimem is connected to "'+session.project+'". Cannot access "'+requested.trim()+'". Connect to that project explicitly first.');
    return session.project;
  }
  connect(store:LocalStore,name:string){
    const selected=name.trim();
    if(!selected||selected.length>120||['this','here','current','it','project'].includes(selected.toLowerCase()))
      throw new Error('Specify an exact existing Scimem project name, such as arkeye');
    const project=store.getProject(selected);
    if(!project)throw new Error('Project "'+selected+'" does not exist in the shared memory database. Capture it in the dashboard first.');
    const record:ActiveSession={version:1,client:this.client,projectId:project.id,project:project.name,connectedAt:new Date().toISOString()};
    const temp=this.path+'.'+randomBytes(5).toString('hex')+'.tmp';
    writeFileSync(temp,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});
    renameSync(temp,this.path);chmodSync(this.path,0o600);
    return this.status(store);
  }
  disconnect(){
    const wasConnected=Boolean(this.load());
    if(wasConnected)unlinkSync(this.path);
    return {connected:false as const,client:this.client,project:null,disconnected:wasConnected};
  }
}
