import React,{useState,useEffect} from 'react';
const fonts=[
  {
    "id": "liquid",
    "label": "Liquid",
    "file": "Liquid.ttf",
    "format": "truetype"
  },
  {
    "id": "gouttes",
    "label": "Gouttes",
    "file": "Gouttes.ttf",
    "format": "truetype"
  },
  {
    "id": "bungee-shade",
    "label": "Bungee Shade",
    "file": "BungeeShade-Regular.ttf",
    "format": "truetype"
  },
  {
    "id": "rubik-bubbles",
    "label": "Rubik Bubbles",
    "file": "RubikBubbles-Regular.ttf",
    "format": "truetype"
  },
  {
    "id": "londrina-shadow",
    "label": "Londrina Shadow",
    "file": "LondrinaShadow-Regular.ttf",
    "format": "truetype"
  }
] as const;
// Resolve bundled files through Vite, including non-root deployments.
const bundledFonts:Record<string,string>={
 'bungee-shade':new URL('./fonts/BungeeShade-Regular.ttf',import.meta.url).href,
 'rubik-bubbles':new URL('./fonts/RubikBubbles-Regular.ttf',import.meta.url).href,
 'londrina-shadow':new URL('./fonts/LondrinaShadow-Regular.ttf',import.meta.url).href,
};
type Target='display'|'body'|'both';
const loaded=new Map<string,Promise<string>>();
function loadFont(id:string){
 const font=fonts.find(f=>f.id===id);
 if(!font)return Promise.resolve('');
 if(!loaded.has(id)){
  const family='PipTest_'+id.replace(/-/g,'_');
  const promise=(async()=>{
   const url=bundledFonts[id]??'/__pip-fonts/'+encodeURIComponent(font.file);
   const face=new FontFace(family,'url("'+url+'") format("'+font.format+'")',{weight:'100 900'});
   await face.load();document.fonts.add(face);return family;
  })().catch(error=>{loaded.delete(id);throw error;});
  loaded.set(id,promise);
 }
 return loaded.get(id)!;
}
export default function FontExperiment(){
 const [open,setOpen]=useState(false);
 const [selected,setSelected]=useState('rubik-bubbles');
 const [target,setTarget]=useState<Target>('display');
 const [status,setStatus]=useState('');
 const [sample,setSample]=useState('');
 useEffect(()=>{
  let current=true;const root=document.documentElement;
  root.style.removeProperty('--pip-test-display');root.style.removeProperty('--pip-test-body');setSample('');
  if(selected==='original'){setStatus('Original Pip fonts.');return;}
  setStatus('Loading local font...');
  void loadFont(selected).then(family=>{
   if(!current)return;
   if(target==='display'||target==='both')root.style.setProperty('--pip-test-display',family);
   if(target==='body'||target==='both')root.style.setProperty('--pip-test-body',family);
   setSample(family);
   setStatus('Loaded locally. Unsupported characters use the original font.');
  }).catch(()=>{if(current)setStatus(bundledFonts[selected]?'Bundled font failed to load. Refresh the preview.':'Font unavailable locally. Run npm run fonts:setup, then refresh.');});
  return()=>{current=false;};
 },[selected,target]);
 useEffect(()=>()=>{document.documentElement.style.removeProperty('--pip-test-display');document.documentElement.style.removeProperty('--pip-test-body');},[]);
 return <aside className="pip-font-lab" aria-label="Font experiment">
  {open&&<div className="pip-font-lab-panel">
   <strong>Font experiment</strong>
   <label htmlFor="pip-lab-font">Font</label>
   <select id="pip-lab-font" value={selected} onChange={e=>setSelected(e.target.value)}>
    <option value="original">Original (Fredoka / Nunito)</option>
    {fonts.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}
   </select>
   <label htmlFor="pip-lab-target">Apply to</label>
   <select id="pip-lab-target" value={target} onChange={e=>setTarget(e.target.value as Target)}>
    <option value="display">Headings and names</option><option value="body">Regular text</option><option value="both">Both</option>
   </select>
   <div className="pip-font-lab-sample" style={{fontFamily:sample||'Fredoka'}}>Aa Bb 123 ★</div>
   <p role="status">{status}</p>
   <button type="button" className="pip-font-lab-reset" onClick={()=>{setSelected('original');setTarget('display');}}>Reset fonts</button>
  </div>}
  <button type="button" className="pip-font-lab-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Close font test':'Font test'}</button>
 </aside>;
}
