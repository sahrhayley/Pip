// User-supplied Mellau click, bundled locally. Web Audio gain works on iOS as well.
const clickUrl=new URL('./assets/button-click.mp3',import.meta.url).href;
let installed=false,volume=50,context:AudioContext|null=null,buffer:AudioBuffer|null=null,master:GainNode|null=null,loading:Promise<void>|null=null;
let pool:HTMLAudioElement[]=[];
let index=0;
export function setButtonVolume(value:number){volume=Math.max(0,Math.min(100,value));if(master&&context)master.gain.setValueAtTime(volume/100,context.currentTime);for(const audio of pool)audio.volume=volume/100;}
function prepare(){
 try{
  const Ctor=window.AudioContext??(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!Ctor)return;
  if(!context||context.state==='closed'){context=new Ctor();master=context.createGain();master.gain.value=volume/100;master.connect(context.destination);buffer=null;loading=null;}
  const ctx=context;
  if(ctx.state!=='running')void ctx.resume().catch(()=>{});
  if(!loading){loading=fetch(clickUrl).then(r=>{if(!r.ok)throw Error('Click unavailable');return r.arrayBuffer();}).then(bytes=>ctx.decodeAudioData(bytes)).then(decoded=>{if(context===ctx)buffer=decoded;}).catch(()=>{loading=null;});}
 }catch{/* Audio must never block interaction. */}
}
export function previewButtonSound(value=volume){
 if(value<=0)return;
 prepare();
 if(context&&buffer&&context.state==='running'){
  try{const node=context.createBufferSource(),gain=context.createGain();node.buffer=buffer;gain.gain.value=value/100;node.connect(gain);gain.connect(context.destination);node.onended=()=>{node.disconnect();gain.disconnect();};node.start();return;}catch{}
 }
 const audio=pool.find(item=>item.paused||item.ended)||pool[index++%pool.length];
 if(audio)try{audio.volume=value/100;audio.currentTime=0;void audio.play().catch(()=>{});}catch{}
}
export function installButtonSounds(){
 if(installed)return;installed=true;
 pool=Array.from({length:4},()=>{const audio=new Audio(clickUrl);audio.preload='auto';audio.volume=volume/100;return audio;});
 document.addEventListener('click',event=>{
  if(!event.isTrusted||!(event.target instanceof Element))return;
  const control=event.target.closest('button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"], input[type="checkbox"], input[type="radio"], select, summary, a[href]');
  if(!control||control.closest(':disabled,[aria-disabled="true"],[inert],[data-silent-click]'))return;
  previewButtonSound();
 },true);
}
