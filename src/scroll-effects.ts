// Viewport entrances for Pip's boxes. Animate the outer shell, never the
// rotating chore faces or button internals. No hidden-until-JS CSS or dependencies.
const targets='.pip-shell :is(.hero,.panel,.progress-card,.child-chore-group,.shared-chore-section,.chore-card-shell,.family-balance-card,.balance-grid>div,.family-balance-values>div,.approval-group,.manage-row,.balance-change-row,.child-settings-card,.bulk-child-settings,.voice-settings,.theme-option,.emoji-chooser,.assignment-options,.profile-settings-tabs,.read-page-bar,.hero-avatar,.profile-art,.child-group-avatar,progress)';
const quickPanels='.balance-adjustment-panel,.approval-panel,.balance-update-panel,.bonus-opportunities-panel';
const quickAnchors='.pip-shell .pip-motion-anchor';
const excluded='.modal-shade,.emoji-chooser-panel,.picture-picker,.pip-select-menu';
type MotionState={armed:boolean;near:boolean;animation?:Animation};
let installed=false;

function entrance(el:HTMLElement,direction:number,index:number):{frames:Keyframe[];duration:number}{
 const side=index%2===0?-1:1;
 const easeOut='cubic-bezier(.16,.76,.32,1)';
 const settle='cubic-bezier(.4,0,.25,1)';
 if(el.matches(quickPanels)){
  return {duration:1080,frames:[
   {opacity:.10,transform:'translate3d('+side*24+'px,'+direction*74+'px,0) rotate('+side*3.5+'deg) scale(.79)',offset:0,easing:easeOut},
   {opacity:1,transform:'translate3d('+side*-5+'px,'+direction*-12+'px,0) rotate('+side*-1.1+'deg) scale(1.055)',offset:.55,easing:settle},
   {opacity:1,transform:'translate3d(0,'+direction*5+'px,0) rotate('+side*.35+'deg) scale(.985)',offset:.79,easing:settle},
   {opacity:1,transform:'none',offset:1}
  ]};
 }
 if(el.matches('.chore-card-shell')){
  return {duration:840,frames:[
   {opacity:.16,transform:'translate3d('+side*12+'px,'+direction*49+'px,0) rotate('+side*5+'deg) scale(.85)',offset:0,easing:easeOut},
   {opacity:1,transform:'translate3d(0,'+direction*-9+'px,0) rotate('+side*-1.4+'deg) scale(1.055)',offset:.58,easing:settle},
   {opacity:1,transform:'translate3d(0,'+direction*3+'px,0) rotate('+side*.4+'deg) scale(.988)',offset:.81,easing:settle},
   {opacity:1,transform:'none',offset:1}
  ]};
 }
 if(el.matches('.family-balance-card,.balance-grid>div,.family-balance-values>div,.theme-option,.hero-avatar,.profile-art,.child-group-avatar')){
  return {duration:740,frames:[
   {opacity:.2,transform:'translate3d(0,'+direction*28+'px,0) scale(.79)',offset:0,easing:easeOut},
   {opacity:1,transform:'translate3d(0,'+direction*-5+'px,0) scale(1.075)',offset:.56,easing:settle},
   {opacity:1,transform:'scale(.985)',offset:.81,easing:settle},
   {opacity:1,transform:'none',offset:1}
  ]};
 }
 if(el.matches('.manage-row,.approval-group,.balance-change-row')){
  return {duration:660,frames:[
   {opacity:.18,transform:'translate3d('+side*24+'px,'+direction*20+'px,0)',offset:0,easing:easeOut},
   {opacity:1,transform:'translate3d('+side*-4+'px,0,0)',offset:.72,easing:settle},
   {opacity:1,transform:'none',offset:1}
  ]};
 }
 if(el.matches('progress')){
  return {duration:810,frames:[
   {opacity:.3,transform:'scaleX(.36)',transformOrigin:'left center',offset:0,easing:easeOut},
   {opacity:1,transform:'scaleX(.96)',transformOrigin:'left center',offset:.7,easing:settle},
   {opacity:1,transform:'scaleX(1)',transformOrigin:'left center',offset:1}
  ]};
 }
 return {duration:770,frames:[
  {opacity:.24,transform:'translate3d(0,'+direction*38+'px,0) scale(.955)',offset:0,easing:easeOut},
  {opacity:1,transform:'translate3d(0,'+direction*-6+'px,0) scale(1.012)',offset:.65,easing:settle},
  {opacity:1,transform:'none',offset:1}
 ]};
}

// A separate scroll-linked effect for the experimental mobile chore page.
// Measure the stationary outer card; move its inner layer so the card's
// existing flip transform and pointer targets stay intact.
function installMobileChoreMotion(){
 const touch=window.matchMedia('(any-pointer: coarse), (max-width: 600px)');
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const selector='.experiment-3d[data-page="Chores"] .chore-card-shell';
 let frame=0;
 let previous=new Set<HTMLElement>();
 function update(){
  frame=0;
  const enabled=touch.matches&&!reduced.matches&&!document.hidden;
  const cards=enabled?Array.from(document.querySelectorAll<HTMLElement>(selector)):[];
  const next=new Set(cards);
  for(const old of previous)if(!next.has(old)){
   old.style.removeProperty('--pip-mobile-scroll-x');
   old.style.removeProperty('--pip-mobile-scroll-y');
   old.style.removeProperty('--pip-mobile-scroll-scale');
   old.style.removeProperty('--pip-mobile-scroll-tilt');
  }
  previous=next;
  if(!enabled||!cards.length)return;
  const top=window.visualViewport?.offsetTop||0;
  const height=window.visualViewport?.height||window.innerHeight;
  const center=top+height/2;
  // Read geometry before writing styles to avoid forced layouts on every card.
  const measurements=cards.map(card=>{
   const rect=card.getBoundingClientRect();
   const relative=Math.max(-1,Math.min(1,(rect.top+rect.height/2-center)/Math.max(height*.48,1)));
   // Pronounced movement through most of the visible viewport, not just the
   // last few pixels at either edge. Each column angles toward the center.
   const edge=Math.max(0,(Math.abs(relative)-.06)/.94);
   const amount=Math.pow(edge,.8);
   const sign=relative<0?-1:1;
   const side=rect.left+rect.width/2<window.innerWidth/2?-1:1;
   const x=side*amount*Math.min(22,rect.width*.13);
   const y=sign*amount*Math.min(95,height*.14);
   return {card,x:x.toFixed(2)+'px',y:y.toFixed(2)+'px',scale:(1-amount*.25).toFixed(4),tilt:(side*sign*amount*12).toFixed(2)+'deg'};
  });
  for(const {card,x,y,scale,tilt} of measurements){
   if(card.style.getPropertyValue('--pip-mobile-scroll-x')!==x)card.style.setProperty('--pip-mobile-scroll-x',x);
   if(card.style.getPropertyValue('--pip-mobile-scroll-y')!==y)card.style.setProperty('--pip-mobile-scroll-y',y);
   if(card.style.getPropertyValue('--pip-mobile-scroll-scale')!==scale)card.style.setProperty('--pip-mobile-scroll-scale',scale);
   if(card.style.getPropertyValue('--pip-mobile-scroll-tilt')!==tilt)card.style.setProperty('--pip-mobile-scroll-tilt',tilt);
  }
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(update);}
 window.addEventListener('scroll',schedule,{passive:true,capture:true});
 window.addEventListener('resize',schedule,{passive:true});
 window.visualViewport?.addEventListener('resize',schedule);
 window.visualViewport?.addEventListener('scroll',schedule);
 touch.addEventListener('change',schedule);reduced.addEventListener('change',schedule);
 document.addEventListener('visibilitychange',schedule);
 new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-page']});
 schedule();
}

export function installScrollEffects(){
 if(!installed)installMobileChoreMotion();
 if(installed||!('IntersectionObserver' in window)||!('animate' in Element.prototype))return;
 installed=true;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const states=new Map<HTMLElement,MotionState>();
 // Track the stationary wrappers of animated panels. Observing the panel itself
 // lets its entrance transform change the intersection and cancel the animation.
 const anchorPanels=new Map<HTMLElement,HTMLElement>();
 let direction=1,lastScroll=window.scrollY;
 window.addEventListener('scroll',()=>{const y=window.scrollY;if(y!==lastScroll)direction=y>lastScroll?1:-1;lastScroll=y;},{passive:true});
 function cancel(state:MotionState){state.animation?.cancel();state.animation=undefined;}
 function play(el:HTMLElement,state:MotionState,index:number){
  // On touch devices these experimental chore cards use scroll-linked motion
  // rather than competing entry animations on the measured outer shell.
  if(el.matches('.experiment-3d[data-page="Chores"] .chore-card-shell')&&window.matchMedia('(any-pointer: coarse), (max-width: 600px)').matches)return;
  const focused=document.activeElement;
  if(reduced.matches||document.hidden||(focused&&el.contains(focused)&&focused.matches(':focus-visible,input,textarea,[contenteditable="true"]')))return;
  cancel(state);
  const {frames,duration}=entrance(el,direction,index);
  // Small, bounded delays so no matter how many cards enter they stay responsive.
  const delay=Math.min(index*75,225);
  const animation=el.animate(frames,{duration,delay,easing:'linear',fill:'backwards'});
  state.animation=animation;
  animation.onfinish=()=>{if(state.animation===animation){state.animation=undefined;animation.cancel();}};
 }
 // A separate, generous exit boundary prevents jitter from the entrance's own
 // transform and prevents a card at the edge from repeatedly re-triggering.
 const outside=new IntersectionObserver(entries=>{
  for(const entry of entries){
   const state=states.get(entry.target as HTMLElement);if(!state)continue;
   state.near=entry.isIntersecting;
   if(!state.near){cancel(state);state.armed=true;}
  }
 },{rootMargin:'24px 0px 24px 0px',threshold:0});
 const visible=new IntersectionObserver(entries=>{
  const entering=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>{
   const delta=direction*(a.boundingClientRect.top-b.boundingClientRect.top);
   return Math.abs(delta)>12?delta:a.boundingClientRect.left-b.boundingClientRect.left;
  });
  let index=0;
  for(const entry of entering){
   const el=entry.target as HTMLElement,state=states.get(el);
   if(!state||!state.armed)continue;
   state.armed=false;
   play(el,state,index++);
  }
 },{threshold:[0,.15],rootMargin:'0px 0px -65px 0px'});
 // Quick panels are observed through their untransformed wrapper, with
 // a pixel-based entry/exit boundary rather than a percentage of panel height.
 const quickOutside=new IntersectionObserver(entries=>{
  for(const entry of entries){
   const panel=anchorPanels.get(entry.target as HTMLElement),state=panel&&states.get(panel);
   if(state&&!entry.isIntersecting){state.armed=true;cancel(state);}
  }
 },{rootMargin:'0px 0px -72px 0px',threshold:0});
 const quickVisible=new IntersectionObserver(entries=>{
  const entering=entries.filter(x=>x.isIntersecting).sort((a,b)=>direction*(a.boundingClientRect.top-b.boundingClientRect.top));
  let index=0;
  for(const entry of entering){
   const panel=anchorPanels.get(entry.target as HTMLElement),state=panel&&states.get(panel);
   if(!panel||!state||!state.armed)continue;
   state.armed=false;play(panel,state,index++);
  }
 },{rootMargin:'0px 0px -104px 0px',threshold:0});
 function register(el:Element){
  if(!(el instanceof HTMLElement)||states.has(el)||!el.matches(targets))return;
  // History rows can animate when revealed inside the scrolling dialog;
  // other modal content retains its existing popup behavior.
  if(el.closest(excluded)&&!el.matches('.balance-history-modal .balance-change-row'))return;
  if(el.matches(quickPanels)&&el.parentElement?.matches(quickAnchors)){
   const anchor=el.parentElement;
   anchorPanels.set(anchor,el);states.set(el,{armed:true,near:false});
   quickOutside.observe(anchor);quickVisible.observe(anchor);return;
  }
  states.set(el,{armed:true,near:false});outside.observe(el);visible.observe(el);
 }
 function scan(node:Node){
  if(!(node instanceof Element))return;
  register(node);node.querySelectorAll(targets).forEach(register);
 }
 function remove(el:HTMLElement,state:MotionState){
  cancel(state);visible.unobserve(el);outside.unobserve(el);states.delete(el);
  for(const [anchor,panel] of anchorPanels)if(panel===el){quickVisible.unobserve(anchor);quickOutside.unobserve(anchor);anchorPanels.delete(anchor);}
 }
 const changes=new MutationObserver(records=>{
  let removed=false;
  for(const record of records){
   for(const node of record.addedNodes)scan(node);
   if(record.removedNodes.length)removed=true;
  }
  if(removed)for(const [el,state] of states)if(!el.isConnected)remove(el,state);
 });
 changes.observe(document.body,{childList:true,subtree:true});
 scan(document.body);
 // Focused content must remain steady and readable; reduced motion takes
 // effect immediately, even if the system preference changes mid-animation.
 document.addEventListener('focusin',event=>{
  if(event.target instanceof Element)for(const [el,state] of states)if(state.animation&&el.contains(event.target))cancel(state);
 });
 reduced.addEventListener('change',()=>{if(reduced.matches)for(const state of states.values())cancel(state);});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const state of states.values())cancel(state);});
}
