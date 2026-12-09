import {Client,InMemoryTransport} from '@modelcontextprotocol/client';
import {makeScimemMcp} from './mcp.js';
import type {LocalStore} from './store.js';

interface Preflight {
  project:string;
  connected:true;
  grounding:{status:'evidence_available'|'no_relevant_evidence';project:string;sourceCount:number};
  text:string;
  sourceCount:number;
  toolCalled:'scimem_get_context';
}

/** A real internal MCP tool call before host-model synthesis. Context is not a user chat message. */
export async function recallViaMcpTool(
  store:LocalStore,clientId:string,question:string,sessionHome:string,
):Promise<Preflight> {
  const server=makeScimemMcp(store,{requireProjectConnection:true,clientId,sessionHome});
  const client=new Client({name:'scimem-native-preflight',version:'0.3.0'});
  const [clientTransport,serverTransport]=InMemoryTransport.createLinkedPair();
  try{
    await Promise.all([server.connect(serverTransport),client.connect(clientTransport)]);
    const result=await client.callTool({
      name:'scimem_get_context',arguments:{question,budget:1800,responseMode:'evidence',requireEvidence:true},
    });
    const text=result.content?.find(part=>part.type==='text');
    if(!text||text.type!=='text')throw new Error('Scimem MCP returned no text');
    if(result.isError)throw new Error(text.text.replace(/^SCIMEM:\s*/,''));
    const parsed=JSON.parse(text.text) as {
      project?:unknown;grounding?:{status?:unknown;project?:unknown;sourceCount?:unknown};
      contextPack?:unknown;sources?:unknown[];
    };
    if(typeof parsed.project!=='string'||!['evidence_available','no_relevant_evidence'].includes(String(parsed.grounding?.status))
      ||typeof parsed.contextPack!=='string'||!Array.isArray(parsed.sources))
      throw new Error('Invalid Scimem MCP context tool response');
    return {
      connected:true,project:parsed.project,
      grounding:{status:parsed.grounding!.status as Preflight['grounding']['status'],
        project:String(parsed.grounding!.project??parsed.project),
        sourceCount:Number(parsed.grounding!.sourceCount??parsed.sources.length)},
      text:parsed.contextPack,
      sourceCount:parsed.sources.length,
      toolCalled:'scimem_get_context',
    };
  }finally{
    await client.close().catch(()=>{});
    await server.close().catch(()=>{});
  }
}
