// User-supplied Mellau button click. Bundled locally; no database or network audio service.
const clickUrl=new URL('./assets/button-click.mp3',import.meta.url).href;
let installed=false;
export function installButtonSounds(){
 if(installed)return;
 installed=true;
 const pool=Array.from({length:4},()=>{
  const audio=new Audio(clickUrl);
  audio.preload='auto';
  return audio;
 });
 let index=0;
 document.addEventListener('click',event=>{
  if(!event.isTrusted||!(event.target instanceof Element))return;
  const control=event.target.closest('button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"], input[type="checkbox"], input[type="radio"], select, summary, a[href]');
  if(!control||control.closest(':disabled,[aria-disabled="true"],[inert]'))return;
  const audio=pool.find(item=>item.paused||item.ended)||pool[index++%pool.length];
  try{audio.currentTime=0;void audio.play().catch(()=>{});}catch{/* Device audio restrictions must not block the action. */}
 },true);
}
