// SCIMEM_NATIVE_OPENCODE_V1: real OpenCode TUI slash command without prompt expansion.
import {Plugin} from '@opencode/plugin/tui';
import {execFile} from 'node:child_process';

function runSession(args){
  return new Promise((resolve,reject)=>{
    execFile('scimem',['session',...args,'--client','opencode'],{
      timeout:8500,maxBuffer:12000,windowsHide:true,
    },(error,stdout,stderr)=>{
      if(error)return reject(new Error(String(stderr||error.message).trim().slice(0,240)));
      try{resolve(JSON.parse(stdout));}
      catch{reject(new Error('Unexpected Scimem CLI response'));}
    });
  });
}

export default Plugin.define({
  id:'scimem.native.command',
  setup(context){
    context.keymap.layer(()=>({
      mode:'global',priority:10,
      commands:[{
        id:'scimem.project',
        title:'Scimem: connect, disconnect or status',
        group:'Scimem',
        palette:true,
        slash:{name:'scimem',arguments:true},
        enabled:()=>true,
        run:async input=>{
          const parts=String(input||'').trim().replace(/^\/scimem\s*/i,'').split(/\s+/).filter(Boolean);
          const action=parts.shift()?.toLowerCase()||'status';
          if(!['connect','disconnect','status'].includes(action)){
            context.ui.toast.show({title:'Scimem',message:'Usage: /scimem connect PROJECT | disconnect | status',variant:'warning',duration:5000});return;
          }
          if(action==='connect'&&!parts.length){
            context.ui.toast.show({title:'Scimem',message:'Choose a saved dataset: /scimem connect arkeye',variant:'warning'});return;
          }
          if(action!=='connect'&&parts.length){
            context.ui.toast.show({title:'Scimem',message:'Only connect accepts a project name',variant:'warning'});return;
          }
          try{
            const result=await runSession([action,...parts]);
            const label=result.connected?'Connected to '+result.project:
              (action==='disconnect'?'Disconnected from Scimem':'Scimem disconnected');
            context.ui.toast.show({title:'Scimem',message:label,variant:'success',duration:3500});
          }catch(error){
            context.ui.toast.show({title:'Scimem',message:String(error.message||error).slice(0,220),variant:'error',duration:5200});
          }
        },
      }],
      bindings:['scimem.project'],
    }));
  },
});
