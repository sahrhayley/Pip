type VoiceState='idle'|'loading'|'playing'|'error';
type VoiceListener=(state:VoiceState)=>void;
let context:AudioContext|null=null,request:AbortController|null=null,source:AudioBufferSourceNode|null=null;
let listener:VoiceListener|undefined;
function audioContext(){
 if(!context){const Audio=window.AudioContext||(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;if(!Audio)throw new Error('Audio unavailable');context=new Audio();}
 return context;
}
function unlock(){try{const ctx=audioContext();if(ctx.state!=='running')void ctx.resume().catch(()=>{});}catch{}}
document.addEventListener('pointerdown',unlock,{passive:true});
document.addEventListener('keydown',unlock);
export function stopSpeaking(){request?.abort();request=null;const old=source;source=null;if(old){try{old.stop();}catch{}old.disconnect();}listener?.('idle');listener=undefined;}
function chunks(text:string){
 const clean=text.trim();if(clean.length<=240)return [clean];
 const result:string[]=[];let rest=clean;
 while(rest.length>240){const slice=rest.slice(0,241);const sentence=Math.max(slice.lastIndexOf('. '),slice.lastIndexOf('! '),slice.lastIndexOf('? '));const space=slice.lastIndexOf(' ');const cut=sentence>80?sentence+1:space>0?space:240;result.push(rest.slice(0,cut).trim());rest=rest.slice(cut).trim();}
 if(rest)result.push(rest);return result;
}
export async function speak(text:string,onState?:VoiceListener){
 if(!text.trim())return;
 stopSpeaking();const controller=new AbortController();request=controller;listener=onState;onState?.('loading');
 try{
  const ctx=audioContext();if(ctx.state!=='running')await ctx.resume();
  for(const part of chunks(text)){
   if(controller.signal.aborted)return;onState?.('loading');
   const response=await fetch('/api/speech',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:part}),signal:controller.signal});
   if(!response.ok){const detail=await response.json().catch(()=>null);throw new Error(detail?.error||'Voice request failed: '+response.status);}
   const buffer=await ctx.decodeAudioData(await response.arrayBuffer());if(controller.signal.aborted)return;
   const node=ctx.createBufferSource();source=node;node.buffer=buffer;node.connect(ctx.destination);onState?.('playing');
   await new Promise<void>(resolve=>{node.onended=()=>{node.disconnect();if(source===node)source=null;resolve();};node.start();});
  }
  if(request===controller){request=null;listener=undefined;onState?.('idle');}
 }catch(error){if(request===controller){console.error('Pip voice playback failed:',error);request=null;listener=undefined;onState?.('error');}}
}
