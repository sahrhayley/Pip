import React,{useState,useEffect} from 'react';
import InflatedText from './InflatedText';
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
    "id": "dynapuff",
    "label": "DynaPuff",
    "file": "DynaPuff.ttf",
    "format": "truetype"
  },
  {
    "id": "cherry-bomb-one",
    "label": "Cherry Bomb One",
    "file": "CherryBombOne-Regular.ttf",
    "format": "truetype"
  }
] as const;
// The bundled fonts are also declared in CSS, so they work on first paint.
const bundledFonts:Record<string,string>={'dynapuff':'DynaPuff','cherry-bomb-one':'Cherry Bomb One'};
type Target='display'|'body'|'both';
const loaded=new Map<string,Promise<string>>();
function loadFont(id:string){
 const font=fonts.find(f=>f.id===id);
 if(!font)return Promise.resolve('');
 const bundled=bundledFonts[id];
 if(bundled)return document.fonts.load('400 34px "'+bundled+'"').then(faces=>{if(!faces.length)throw new Error('Bundled font missing');return '"'+bundled+'"';});
 if(!loaded.has(id)){
  const family='PipTest_'+id.replace(/-/g,'_');
  const promise=(async()=>{
   const url='/__pip-fonts/'+encodeURIComponent(font.file);
   const face=new FontFace(family,'url("'+url+'") format("'+font.format+'")',{weight:id==='dynapuff'?'400 700':'400'});
   await face.load();document.fonts.add(face);return family;
  })().catch(error=>{loaded.delete(id);throw error;});
  loaded.set(id,promise);
 }
 return loaded.get(id)!;
}
export default function FontExperiment(){
 const [open,setOpen]=useState(false);
 const [selected,setSelected]=useState('cherry-bomb-one');
 const [target,setTarget]=useState<Target>('display');
 const [status,setStatus]=useState('');
 const [sample,setSample]=useState('');
 useEffect(()=>{
  let current=true;const root=document.documentElement;
  root.style.setProperty('--pip-test-display','"Fredoka"');root.style.setProperty('--pip-test-body','"Nunito"');setSample('');
  if(selected==='original'){setStatus('Original Pip fonts.');return;}
  if(selected==='cherry-bomb-one'&&(target==='display'||target==='both'))root.style.setProperty('--pip-test-display','"Cherry Bomb One"');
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
   <div className="pip-font-lab-sample" style={{fontFamily:sample||'Fredoka'}}><InflatedText text="Soft 3D Aa 123"/></div>
   <p role="status">{status}</p>
   <button type="button" className="pip-font-lab-reset" onClick={()=>{setSelected('original');setTarget('display');}}>Reset fonts</button>
  </div>}
  <button type="button" className="pip-font-lab-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Close font test':'Font test · Puffy'}</button>
 </aside>;
}
