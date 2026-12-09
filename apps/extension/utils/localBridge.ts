/** Local capture API boundary: a stale extension token must never create endless 401 capture attempts. */
export const LOCAL_TOKEN_KEY='scimem_local_extension_token';
export const LOCAL_PROJECT_KEY='scimem_local_extension_project';
export const LOCAL_INSTALLATION_ID_KEY='scimem_local_installation_id';
let pendingInstallationId:Promise<string>|null=null;

/** One stable, profile-specific public identifier; the secret is still the paired token. */
export function loadOrCreateInstallationId(storage:{get:(key:string)=>Promise<Record<string,unknown>>;set:(value:Record<string,string>)=>Promise<void>}):Promise<string>{
  if(!pendingInstallationId)pendingInstallationId=(async()=>{
    const stored=await storage.get(LOCAL_INSTALLATION_ID_KEY);
    const previous=stored[LOCAL_INSTALLATION_ID_KEY];
    if(typeof previous==='string'&&/^[0-9a-f-]{36}$/i.test(previous))return previous;
    const id=crypto.randomUUID();
    await storage.set({[LOCAL_INSTALLATION_ID_KEY]:id});
    return id;
  })().catch(error=>{pendingInstallationId=null;throw error;});
  return pendingInstallationId;
}

export class LocalPairingExpiredError extends Error {
  constructor(){
    super('The saved Scimem extension connection has expired or was replaced. Open the local dashboard, generate a new Extension pairing code, and enter it here. Your selected project and saved sources are safe.');
    this.name='LocalPairingExpiredError';
  }
}

export async function localApiRequest<T>(
  base:string,path:string,token:string|null,extensionId:string,body?:unknown,installationId?:string,
):Promise<T> {
  const response=await fetch(base+'/api/v1/'+path,{
    method:body===undefined?'GET':'POST',
    headers:{
      'Content-Type':'application/json',
      ...(token?{Authorization:'Bearer '+token}:{}),
      ...(extensionId?{'X-SCIMEM-Extension-ID':extensionId}:{}),
      ...(installationId?{'X-SCIMEM-Installation-ID':installationId}:{}),
    },
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const data=await response.json().catch(()=>({})) as {error?:string;code?:string};
  if((response.status===401&&token)
    ||(response.status===403&&token&&(data.code==='extension_pairing_required'||data.error==='Extension must be paired')))
    throw new LocalPairingExpiredError();
  if(!response.ok)throw new Error(data.error||'Local Scimem returned HTTP '+response.status);
  return data as T;
}

export function isLocalPairingExpired(error:unknown):error is LocalPairingExpiredError {
  return error instanceof LocalPairingExpiredError;
}

/** Clear the invalid secret only. Keep the chosen project and capture preferences. */
export async function clearRejectedPairing(
  storage:{
    get?:(key:string)=>Promise<Record<string,unknown>>;
    remove:(key:string)=>Promise<void>;
  },
  expectedToken?:string,
):Promise<boolean> {
  // A delayed 401 from an earlier request must never erase a freshly paired token.
  if(expectedToken){
    if(!storage.get)return false;
    const saved=await storage.get(LOCAL_TOKEN_KEY);
    if(saved[LOCAL_TOKEN_KEY]!==expectedToken)return false;
  }
  await storage.remove(LOCAL_TOKEN_KEY);
  return true;
}
