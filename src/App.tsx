import {useEffect,useState,useRef,type CSSProperties,type FormEvent} from 'react';

type Page='Home'|'Chores'|'Goals'|'Games'|'Profile';
type Profile={id:string;display_name:string;emoji:string;theme:string;avatar_media_id:string|null;role:'parent'|'child';family_id:string};
type Child={id:string;display_name:string;emoji:string;theme:string;avatar_media_id:string|null;login?:string;setup_pending?:boolean;currency_id:string;require_chore_approval:boolean;require_redemption_approval:boolean};
type Item={id:string;name:string;icon:string|null;color:string;points:number;media_id:string|null;status?:string|null;recurrence?:string;starts_on?:string;ends_on?:string|null;currency_id?:string;all_children?:boolean;assigned_names?:string[]};
type Currency={id:string;name:string;symbol:string;kind:string;minor_units:number};
type Dashboard={user:Profile;family:{id:string;name:string;timezone:string};children:Child[];currencies:Currency[];currency?:Currency;child:Child|null;chores:Item[];choreLibrary?:Item[];goals:Item[];pending:{id:string;name:string;points:number;day:string}[];redemptions:{id:string;name:string;points:number;status:string;symbol:string;minor_units:number}[];balance:number;today:number;lifetime:number};
type ItemKind='chore'|'goal';
const tabs:[Page,string][]=[['Home','🏠'],['Chores','🧹'],['Goals','🎁'],['Games','🎮'],['Profile','🌱']];
const pictures=['🐱','🦊','🐸','🦄','🐙','🐼','🦋','🌈','🐉','⭐','🍓','🐝','🚀','🍉','🐢','🎈'];
const emojis=['🌱',...pictures];
const themes = {
  lavender: { name: 'Lavender', primary: '#8250b8', secondary: '#9857b9', bg: '#faf3ff' },
  bubblegum: { name: 'Bubblegum', primary: '#db2777', secondary: '#ec4899', bg: '#fff0f6' },
  ocean: { name: 'Ocean', primary: '#0369a1', secondary: '#0891b2', bg: '#edf8ff' },
  mint: { name: 'Mint', primary: '#047857', secondary: '#0d9488', bg: '#edfdf4' },
  sunshine: { name: 'Sunshine', primary: '#b45309', secondary: '#d97706', bg: '#fff8e7' },
  midnight: { name: 'Midnight', primary: '#1e293b', secondary: '#475569', bg: '#e2e8f0' },
  peach: { name: 'Peach', primary: '#c2410c', secondary: '#fb923c', bg: '#fff1e6' },
  rose: { name: 'Rose', primary: '#be123c', secondary: '#fb7185', bg: '#fff1f2' }
};



async function request<T=unknown>(path:string,body?:object,signal?:AbortSignal):Promise<T>{
 const response=await fetch('/api'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?undefined:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:body===undefined?undefined:JSON.stringify(body),signal});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data)throw Object.assign(new Error(data?.error||'Cannot connect to Pip. Check the server.'),{status:response.status});
 return data as T;
}
const msg=(e:unknown)=>e instanceof Error?e.message:'Something went wrong.';
const isStarCurrency=(currency?:Currency)=>!currency||(currency.minor_units===0&&((currency.symbol==='pts'&&(!currency.name||currency.name==='Points'))||(currency.symbol==='stars'&&(!currency.name||currency.name==='Stars'))));
const currencyLabel=(currency?:Currency)=>isStarCurrency(currency)?'stars':currency!.symbol;
const currencyName=(currency:Currency)=>isStarCurrency(currency)?'Stars':currency.name;
const format=(value:number,currency?:Currency)=>isStarCurrency(currency)?value.toLocaleString()+' '+(value===1?'star':'stars'):currency?.minor_units?(value/10**currency.minor_units).toFixed(currency.minor_units)+' '+currency.symbol:value.toLocaleString()+' '+currencyLabel(currency);
const toMinor=(value:string,currency?:Currency)=>Math.round(Number(value)*10**(currency?.minor_units||0));
function requestKey(){
 const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
 const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
async function readImage(file?:File|null):Promise<string|undefined>{
 if(!file)return undefined;
 if(file.size>2*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Choose a PNG, JPG or WebP under 2 MB.');
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('Could not read the image.'));reader.readAsDataURL(file);});
}
function Art({emoji,media,className=''}:{emoji:string;media?:string|null;className?:string}){
 return media?<img className={'pip-art '+className} src={'/api/media/'+media} alt="" />:<span className={className}>{emoji}</span>;
}
const emojiGroups=[
 {name:'Favorites',items:['🌱','⭐','🌈','❤️','💜','💖','✨','🎀','🦄','🦋','🌸','🌻','🍓','🍉','🎈','🎉']},
 {name:'Animals',items:['🐱','🐶','🦊','🐸','🐼','🐰','🐻','🐨','🐯','🦁','🐵','🐧','🐙','🐢','🐝','🐉']},
 {name:'Chores',items:['🧹','🧺','🧽','🧼','🪥','🛏️','🧸','👕','👟','🍽️','🥣','🗑️','🚿','📚','✏️','🎒']},
 {name:'Rewards',items:['🎁','🍦','🍬','🍭','🍕','🍿','🎮','🎨','🎬','🎡','🛝','🚀','🏆','🎟️','🧩','🛍️']},
 {name:'Currency',items:['⭐','🌟','🪙','💎','💰','💵','💸','🪄','❤️','💜','🍀','🦋','🌈','⚡','🔮','👑','{value,onChange,length=3,showPictures=false}:{value:string[];onChange:(v:string[])=>void;length?:3|6;showPictures?:boolean}){
 return <div className="picture-picker"><p>Tap {length===3?'three':'six'} pictures in order.</p><div className="picture-slots" aria-label={value.length+' of '+length+' pictures selected'}>{Array.from({length},(_,i)=><span className={value[i]?'filled':''} key={i}>{value[i]?(showPictures?value[i]:'✓'):i+1}</span>)}</div><div className="emoji-grid">{pictures.map(p=><button type="button" key={p} aria-label={'Choose '+p} disabled={value.length>=length} onClick={()=>onChange([...value,p])}>{p}</button>)}</div><div className="form-actions"><button type="button" disabled={!value.length} onClick={()=>onChange(value.slice(0,-1))}>Undo</button><button type="button" disabled={!value.length} onClick={()=>onChange([])}>Clear</button></div></div>;
}
function rememberedChildCode(){try{return localStorage.getItem('pip.childLoginCode')||'';}catch{return '';}}
function rememberChildCode(code:string){try{if(code)localStorage.setItem('pip.childLoginCode',code);else localStorage.removeItem('pip.childLoginCode');}catch{}}
function Recovery({resetToken,onClose}:{resetToken:string|null;onClose:()=>void}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent){
  e.preventDefault();setError('');setNotice('');
  if(resetToken&&password!==confirm){setError('Passwords must match.');return;}
  setBusy(true);
  try{if(resetToken){await request('/reset-password',{token:resetToken,password});setPassword('');setConfirm('');setNotice('Password changed. Sign in with your new password.');}else{const result=await request<{message:string}>('/forgot-password',{email});setNotice(result.message);}}
  catch(e){setError(msg(e));}finally{setBusy(false);}
 }
 return <main className="pip-shell login-shell"><header className="pip-header"><h1>Pip<span>.</span></h1></header><section className="panel"><h2>{resetToken?'Choose a new password':'Forgot your password?'}</h2><p>{resetToken?'Enter a new parent password.':'Enter your parent account email to request a reset link.'}</p>
 {!notice&&<form className="item-form" onSubmit={submit}>{resetToken?<><label>New password<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm password<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label></>:<label>Email<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>}{error&&<p className="pip-error" role="alert">{error}</p>}<button className="complete-btn" disabled={busy}>{busy?'Please wait…':resetToken?'Reset password':'Send reset link'}</button></form>}
 {notice&&<p className="pip-notice" role="status">{notice}</p>}<button className="text-action" onClick={onClose}>Back to sign in</button></section></main>;
}
function ChildSetup({onLogin,onClose}:{onLogin:()=>Promise<void>;onClose:()=>void}){
 const [code,setCode]=useState(''),[sequence,setSequence]=useState<string[]>([]),[confirmation,setConfirmation]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();setError('');if(sequence.join('|')!==confirmation.join('|')){setError('Choose the same three pictures again.');return;}
 setBusy(true);try{const data=await request<{login:string}>('/child-setup',{code,pictures:sequence});rememberChildCode(data.login);await onLogin();}catch(e){setError(msg(e));}finally{setBusy(false);}}
 return <main className="pip-shell login-shell"><header className="pip-header"><h1>Pip<span>.</span></h1></header><section className="panel"><h2>Choose your picture password!</h2><form className="item-form" onSubmit={submit}><label>One-time setup code from your parent<input required autoCapitalize="none" spellCheck={false} autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} /></label><PicturePicker value={sequence} onChange={setSequence} showPictures/><strong>Choose the same pictures again</strong><PicturePicker value={confirmation} onChange={setConfirmation} showPictures/>{error&&<p className="pip-error" role="alert">{error}</p>}<button className="complete-btn" disabled={busy||sequence.length!==3||confirmation.length!==3}>{busy?'Saving…':'Start using Pip!'}</button></form><button className="text-action" onClick={onClose}>Back to sign in</button></section></main>;
}
function ChildAccess({child,onRefresh,busy}:{child:Child;onRefresh:()=>void;busy:boolean}){
 const [code,setCode]=useState(''),[show,setShow]=useState(false),[parentPassword,setParentPassword]=useState(''),[revealed,setRevealed]=useState<string[]>([]),[error,setError]=useState(''),[working,setWorking]=useState(false);
 useEffect(()=>{if(!revealed.length)return;const timer=window.setTimeout(()=>{setRevealed([]);setShow(false);},30000);return()=>window.clearTimeout(timer);},[revealed]);
 async function generate(){if(!child.setup_pending&&!confirm('Let this child choose a new password? Their previous login will stop working.'))return;setWorking(true);setError('');setRevealed([]);setShow(false);setParentPassword('');try{const result=await request<{code:string}>('/children/setup-code',{childId:child.id});setCode(result.code);onRefresh();}catch(e){setError(msg(e));}finally{setWorking(false);}}
 async function reveal(e:FormEvent){e.preventDefault();setWorking(true);setError('');try{const result=await request<{pictures:string[]}>('/children/reveal-picture',{childId:child.id,parentPassword});setRevealed(result.pictures);}catch(e){setError(msg(e));}finally{setParentPassword('');setWorking(false);}}
 return <div className="child-access"><p>{child.setup_pending?'Waiting for child to choose a password.':'Picture password is set.'}</p><button className="add-item" disabled={busy||working} onClick={()=>void generate()}>{child.setup_pending?'Generate setup code':'Let child choose a new password'}</button>{code&&child.setup_pending&&<div className="panel"><p>On the child’s tablet, select Child → Set up my account. Enter this one-time code (expires in 24 hours):</p><strong className="login-code" style={{userSelect:'all'}}>{code}</strong></div>}
 {!child.setup_pending&&<><button className="text-action" disabled={busy||working} onClick={()=>{setShow(!show);setRevealed([]);setParentPassword('');setError('');}}>{show?'Hide picture password':'Show picture password'}</button>{show&&(!revealed.length?<form className="item-form" onSubmit={reveal}><label>Confirm your parent password<input type="password" required autoComplete="current-password" value={parentPassword} onChange={e=>setParentPassword(e.target.value)}/></label><button className="add-item" disabled={working}>Reveal pictures</button></form>:<div className="picture-slots" aria-label="Child picture password">{revealed.map((p,i)=><span key={i} style={{fontSize:30,width:42}}>{p}</span>)}</div>)}</>}
 {error&&<p className="pip-error" role="alert">{error}</p>}</div>;
}
function Login({onLogin,onForgot}:{onLogin:()=>Promise<void>;onForgot:()=>void}){
 const [setup,setSetup]=useState(false);
 const [mode,setMode]=useState<'parent'|'child'|'register'>(()=>rememberedChildCode()?'child':'parent');
 const [pictureLength,setPictureLength]=useState<3|6>(3),[remember,setRemember]=useState(()=>!!rememberedChildCode());
 const [login,setLogin]=useState(()=>rememberedChildCode()),[password,setPassword]=useState(''),[name,setName]=useState(''),[family,setFamily]=useState('');
 const [sequence,setSequence]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 function changeMode(m:typeof mode){setMode(m);setPassword('');setSequence([]);setPictureLength(3);setLogin(m==='child'?rememberedChildCode():'');setError('');}
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{
 if(mode==='register')await request('/register',{email:login,password,name,family});
 else {await request('/login',{role:mode,login,password,pictures:sequence});if(mode==='child')rememberChildCode(remember?login.trim().toLowerCase():'');}
 setPassword('');setSequence([]);await onLogin();
 }catch(e){setError(msg(e));setSequence([]);}finally{setBusy(false);}}
 if(setup)return <ChildSetup onLogin={onLogin} onClose={()=>setSetup(false)}/>;
 return <main className="pip-shell login-shell"><header className="pip-header"><h1>Pip<span>.</span></h1></header><section className="hero"><h2>Little steps. Big rewards.</h2><p>A place to grow, earn and play.</p></section><section className="panel">
 <div className="mode-buttons"><button className={mode==='parent'?'chosen':''} onClick={()=>changeMode('parent')}>Parent</button><button className={mode==='child'?'chosen':''} onClick={()=>changeMode('child')}>Child</button></div>
 <h2>{mode==='register'?'Create your family':mode==='child'?'Picture login':'Parent login'}</h2>
 <form className="item-form" onSubmit={submit}>
 {mode==='register'&&<><label>Your name<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label>Family name<input required maxLength={80} value={family} onChange={e=>setFamily(e.target.value)}/></label></>}
 <label>{mode==='child'?'Your login code':'Email'}<input type={mode==='child'?'text':'email'} autoComplete="username" autoCapitalize="none" spellCheck={false} required value={login} onChange={e=>setLogin(e.target.value)} placeholder={mode==='child'?'Ask your parent for your code':'you@example.com'}/></label>
 {mode==='child'?<><label className="toggle-row"><input type="checkbox" checked={remember} onChange={e=>{setRemember(e.target.checked);if(!e.target.checked)rememberChildCode('');}}/> Remember my login code on this device</label><PicturePicker value={sequence} onChange={setSequence} length={pictureLength}/><button type="button" className="text-action" onClick={()=>{setPictureLength(pictureLength===3?6:3);setSequence([]);setError('');}}>{pictureLength===3?'My old password has six pictures':'Use three pictures instead'}</button></>:<label>Password<input type="password" autoComplete={mode==='register'?'new-password':'current-password'} required minLength={mode==='register'?12:undefined} maxLength={256} value={password} onChange={e=>setPassword(e.target.value)} placeholder={mode==='register'?'At least 12 characters':''}/></label>}
 {error&&<p role="alert" className="pip-error">{error}</p>}
 <button className="complete-btn" disabled={busy||(mode==='child'&&sequence.length!==pictureLength)}>{busy?'Please wait…':mode==='register'?'Create family':'Sign in'}</button>
 </form>
 {mode==='child'&&<button className="text-action" onClick={()=>setSetup(true)}>Set up my account</button>}
 {mode==='parent'&&<button className="text-action" onClick={onForgot}>Forgot password?</button>}
 {mode!=='child'&&<button className="text-action" onClick={()=>changeMode(mode==='register'?'parent':'register')}>{mode==='register'?'Already have an account? Sign in':'New to Pip? Create a family'}</button>}
 </section></main>;
}

export default function App(){
 const [resetToken,setResetToken]=useState<string|null>(()=>new URLSearchParams(window.location.hash.slice(1)).get('reset'));
 const [forgot,setForgot]=useState(false);
 useEffect(()=>{if(window.location.hash.startsWith('#reset='))window.history.replaceState(null,'',window.location.pathname+window.location.search);},[]);

 const [user,setUser]=useState<Profile|null>(null),[checking,setChecking]=useState(true),[startupError,setStartupError]=useState('');
 const [data,setData]=useState<Dashboard|null>(null),[page,setPage]=useState<Page>('Home'),[selectedChild,setSelectedChild]=useState('');
 const [revision,setRevision]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [selected,setSelected]=useState<string|null>(null),[adding,setAdding]=useState<ItemKind|null>(null);
 const [childMode,setChildMode]=useState<'create'|'reset'|null>(null),[profileName,setProfileName]=useState('');
 const locked=useRef(false);
 const isParent=user?.role==='parent';
 const current=data?.user||user;
 const theme=current?.theme||'lavender';
 const colors=themes[theme as keyof typeof themes]||themes.lavender;
 const child=data?.child;
 const currency=data?.currency;
 const chores=data?.chores||[],goals=data?.goals||[],choreLibrary=data?.choreLibrary||[];
 const task=chores.find(c=>c.id===selected);
 const done=chores.filter(c=>c.status==='approved'||c.status==='pending');
 const now=new Date();
 const greeting=now.getHours()<12?'Good morning':now.getHours()<18?'Good afternoon':'Good evening';
 const fmt=(v:number)=>format(v,currency);

 async function checkSession(){
  try{setStartupError('');const s=await request<{user:Profile|null}>('/session');setUser(s.user);setData(null);setSelectedChild('');setPage('Home');}
  catch(e){setStartupError(msg(e));throw e;}finally{setChecking(false);}
 }
 useEffect(()=>{void checkSession().catch(()=>{});},[]);
 useEffect(()=>{
  if(!user)return;
  const controller=new AbortController();let running=false;
  async function refresh(){
   if(running||controller.signal.aborted||locked.current)return;
   running=true;
   try{const next=await request<Dashboard>('/dashboard'+(selectedChild?'?child='+encodeURIComponent(selectedChild):''),undefined,controller.signal);if(!controller.signal.aborted){setData(next);}}
   catch(e){if(!controller.signal.aborted){if((e as {status?:number}).status===401){setUser(null);setData(null);}else setError(msg(e));}}
   finally{running=false;}
  }
  void refresh();const timer=window.setInterval(refresh,5000);
  const focus=()=>{if(document.visibilityState==='visible')void refresh();};
  window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  return()=>{controller.abort();window.clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
 },[user?.id,selectedChild,revision]);
 useEffect(()=>{setProfileName(current?.display_name||'');},[current?.id,current?.display_name]);
 async function mutate(path:string,body:object,success?:string):Promise<boolean>{
  if(locked.current)return false;
  locked.current=true;setBusy(true);setError('');setNotice('');
  try{const result=await request<{id?:string}>(path,body);if(path==='/children'&&result.id){setSelectedChild(result.id);setData(null);}if(success)setNotice(success);return true;}
  catch(e){if((e as {status?:number}).status===401){setUser(null);setData(null);}setError(msg(e));return false;}
  finally{locked.current=false;setBusy(false);setRevision(x=>x+1);}
 }
 async function logout(){if(await mutate('/logout',{})){setUser(null);setData(null);setPage('Home');setSelectedChild('');setSelected(null);setAdding(null);setChildMode(null);setNotice('');}}
 function chooseChild(id:string){setSelectedChild(id);setData(null);setSelected(null);setAdding(null);setChildMode(null);setNotice('');setError('');}
 async function archive(kind:ItemKind,id:string){if(!child||!confirm('Remove this '+kind+'? Earned rewards and history will be preserved.'))return;await mutate('/items/archive',{kind,id,childId:child.id},'Removed.');}
 async function redeem(g:Item){if(!confirm('Request '+g.name+' for '+fmt(g.points)+'?'))return;await mutate('/redeem',{id:g.id,requestKey:requestKey()},'Reward requested!');}
 async function changeImage(file?:File|null){try{const image=await readImage(file);if(image)await mutate('/profile',{image},'Profile picture saved.');}catch(e){setError(msg(e));}}
 async function archiveFamilyChore(id:string){if(!confirm('Remove this chore for everyone it is assigned to? Earned stars and history will be preserved.'))return;await mutate('/chores/archive',{id},'Chore removed.');}
 function familyChoreGrid(){return <div className="task-grid">{choreLibrary.map(c=><div className="editable-card" key={c.id}><article className="task-card" style={{background:c.color}}><Art className="task-icon" emoji={c.icon||'⭐'} media={c.media_id}/><strong>{c.name}</strong><span className="point-pill">+{format(c.points,data?.currencies.find(x=>x.id===c.currency_id))}</span><small>{c.all_children?'All children (including new children)':c.assigned_names?.join(', ')||'No active children'}</small><small>{c.recurrence} · {c.starts_on}</small></article><button className="delete-item" aria-label={'Remove '+c.name+' for everyone'} disabled={busy} onClick={()=>void archiveFamilyChore(c.id)}>🗑️</button></div>)}</div>;}
 function taskGrid(){return <div className="task-grid">{chores.map(c=><div className="editable-card" key={c.id}><button className="task-card" style={{background:c.color}} onClick={()=>setSelected(c.id)}><Art className="task-icon" emoji={c.icon||'⭐'} media={c.media_id}/><strong>{c.name}</strong><span className="point-pill">{c.status==='approved'?'✓ Done':c.status==='pending'?'⏳ Waiting':c.status==='rejected'?'Try again':'+'+fmt(c.points)}</span>{isParent&&<small>{c.recurrence} · {c.starts_on}</small>}</button>{isParent&&<button className="delete-item" aria-label={'Remove '+c.name} disabled={busy} onClick={()=>void archive('chore',c.id)}>🗑️</button>}</div>)}</div>;}
 function approvals(){return <section className="panel"><h2>Approvals</h2>{!data?.pending.length&&!data?.redemptions.some(r=>r.status==='pending'||r.status==='approved')&&<p>All caught up!</p>}{data?.pending.map(x=><div className="manage-row" key={x.id}><div><strong>{x.name}</strong><p>{x.day} · {fmt(x.points)}</p></div><div className="form-actions"><button disabled={busy} onClick={()=>void mutate('/review',{id:x.id,approve:true},'Approved.')}>✓</button><button disabled={busy} onClick={()=>void mutate('/review',{id:x.id,approve:false},'Rejected.')}>✕</button></div></div>)}{data?.redemptions.filter(x=>x.status==='pending'||x.status==='approved').map(x=><div className="manage-row" key={x.id}><div><strong>🎁 {x.name}</strong><p>{format(x.points,{id:'',name:'',kind:'',symbol:x.symbol,minor_units:x.minor_units})} · {x.status}</p></div><div className="form-actions">{x.status==='pending'?<><button disabled={busy} onClick={()=>void mutate('/redemptions/review',{id:x.id,action:'approve'},'Approved.')}>✓</button><button disabled={busy} onClick={()=>void mutate('/redemptions/review',{id:x.id,action:'reject'},'Refunded.')}>✕</button></>:<button disabled={busy} onClick={()=>void mutate('/redemptions/review',{id:x.id,action:'fulfill'},'Delivered.')}>Delivered</button>}</div></div>)}</section>;}
 useEffect(()=>{const root=document.documentElement;root.style.setProperty('--pip-primary',colors.primary);root.style.setProperty('--pip-secondary',colors.secondary);root.style.setProperty('--pip-bg',colors.bg);return()=>{root.style.removeProperty('--pip-primary');root.style.removeProperty('--pip-secondary');root.style.removeProperty('--pip-bg');};},[colors.primary,colors.secondary,colors.bg]);
 const vars={'--pip-primary':colors.primary,'--pip-secondary':colors.secondary,'--pip-bg':colors.bg} as CSSProperties;
 if(checking||startupError)return <main className="pip-shell"><h1>Pip.</h1><section className="panel">{startupError?<><p role="alert">{startupError}</p><button className="add-item" onClick={()=>{setChecking(true);void checkSession().catch(()=>{});}}>Retry connection</button></>:<p>Connecting to Pip…</p>}</section></main>;
 if(resetToken||forgot)return <Recovery resetToken={resetToken} onClose={()=>{setResetToken(null);setForgot(false);setUser(null);setData(null);void checkSession().catch(()=>{});}}/>;
 if(!user)return <Login onLogin={checkSession} onForgot={()=>setForgot(true)}/>;
 return <main className="pip-shell themed-shell" style={vars}>
 <header className="pip-header"><h1>Pip<span>.</span></h1><span className="parent-indicator">{isParent?'Parent':'My Pip'}</span></header>
 {isParent&&<section className="panel child-selector"><label>Managing child <select value={selectedChild||child?.id||''} disabled={busy||!data} onChange={e=>chooseChild(e.target.value)}><option value="" disabled>Choose a child</option>{data?.children.map(c=><option value={c.id} key={c.id}>{c.emoji} {c.display_name}</option>)}</select></label><button className="add-item" disabled={busy} onClick={()=>setChildMode('create')}>＋ Add child</button></section>}
 {error&&<div className="pip-error" role="alert">{error} <button aria-label="Dismiss error" onClick={()=>setError('')}>×</button></div>}
 {notice&&<div className="pip-notice" role="status">{notice}<button aria-label="Dismiss" onClick={()=>setNotice('')}>×</button></div>}
 {!data&&<section className="panel"><p>Loading your family…</p></section>}
 {data&&page==='Home'&&<>
 <section className="hero"><div className="greeting"><Art className="hero-avatar" emoji={current?.emoji||'🌱'} media={current?.avatar_media_id}/><div><small>{isParent?data.family.name:'My Pip'}</small><h2>{greeting}, {current?.display_name}!</h2><p>{now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',timeZone:data.family.timezone})}</p></div></div><div className="balance-grid"><div><span>⭐</span><small>Today {isParent&&child?'· '+child.display_name:''}</small><strong>{fmt(data.today)}</strong></div><div><span aria-hidden="true"><svg width="1.25em" height="1.25em" viewBox="0 0 32 32" style={{display:'block'}}><path d="M25 12c3-1 5 1 4 3-.7 1.4-2.2 1.3-3 .6" fill="none" stroke="#db2777" strokeWidth="1.8" strokeLinecap="round"/><path d="M9 9 7 5c4-.4 6 1.7 7 3" fill="#f9a8d4" stroke="#be185d" strokeWidth="1.4" strokeLinejoin="round"/><path d="M26 15c0 4.1-2.1 7.2-5.4 8.6L20 27h-4l-.6-2.2h-4L11 27H7l-.7-4.8C4.9 21.2 4 19.6 4 18H1.8v-6H6c2-3 5.1-4.6 9.4-4.6C21.5 7.4 26 10.5 26 15Z" fill="#f9a8d4" stroke="#be185d" strokeWidth="1.4" strokeLinejoin="round"/><circle cx="8.3" cy="13.1" r="1.1" fill="#831843"/><path d="M13 10h7" stroke="#9d174d" strokeWidth="1.5" strokeLinecap="round"/><circle cx="16.5" cy="4.5" r="3.5" fill="#facc15" stroke="#a16207" strokeWidth="1.1"/><path d="M16.5 2.8v3.4" stroke="#a16207" strokeWidth="1.1" strokeLinecap="round"/></svg></span><small>Balance</small><strong>{fmt(data.balance)}</strong></div></div><p className="lifetime">Lifetime earned: {fmt(data.lifetime)}</p></section>
 {isParent&&!child?<section className="panel"><h2>Let's get started!</h2><p>Add a child to create their own chores, goals and picture login.</p><button className="add-item" onClick={()=>setChildMode('create')}>Add a child</button></section>:<>
 {isParent?approvals():<section className="progress-card"><div><strong>Today's progress</strong><span>{done.length} of {chores.length} chores</span></div><progress max={Math.max(1,chores.length)} value={done.length}/></section>}
 <section className="task-section"><div className="section-heading"><h2>{isParent?'Assigned chores':'Available tasks'}</h2><button onClick={()=>setPage('Chores')}>View all →</button></div>{chores.length?taskGrid():<p>No chores assigned yet.</p>}</section>
 <section className="panel reward-preview"><span>🎁</span><div><h2>{isParent?'Rewards':'My rewards'}</h2><p>Save {currencyLabel(currency)} for something special.</p></div><button onClick={()=>setPage('Goals')}>Explore →</button></section></>}
 </>}
 {data&&page==='Chores'&&<section className="task-section"><h2>{isParent?'Manage family chores':'My chores'}</h2>{isParent&&<><button className="add-item" disabled={busy} onClick={()=>setAdding('chore')}>＋ Add chore</button><p>Chores can be assigned to everyone or specific children.</p></>}{!(isParent?choreLibrary:chores).length&&<p>No chores yet!</p>}{isParent?familyChoreGrid():taskGrid()}</section>}
 {data&&page==='Goals'&&<section className="task-section"><h2>{isParent?'Manage goals':'My goals'}</h2><p className="goal-intro">Available: {fmt(data.balance)}</p>{isParent&&<button className="add-item" disabled={!child||busy} onClick={()=>setAdding('goal')}>＋ Add goal</button>}{!goals.length&&<p>No active goals yet.</p>}<div className="task-grid">{goals.map(g=><div className="editable-card" key={g.id}><article className="task-card" style={{background:g.color}}><Art className="task-icon" emoji={g.icon||'🎁'} media={g.media_id}/><strong>{g.name}</strong><span className="point-pill">{fmt(g.points)} · {data.balance>=g.points?'Ready':'🔒'}</span><progress max={g.points} value={Math.max(0,Math.min(data.balance,g.points))}/>{!isParent&&<button className="add-item" disabled={busy||data.balance<g.points} onClick={()=>void redeem(g)}>Request reward</button>}</article>{isParent&&<button className="delete-item" disabled={busy} aria-label={'Remove '+g.name} onClick={()=>void archive('goal',g.id)}>🗑️</button>}</div>)}</div>
 {!!data.redemptions.length&&<section className="panel"><h2>Reward history</h2>{data.redemptions.map(r=><div className="manage-row" key={r.id}><span>{r.name} · {format(r.points,{id:'',name:'',kind:'',symbol:r.symbol,minor_units:r.minor_units})}</span><strong>{r.status}</strong></div>)}</section>}{isParent&&approvals()}</section>}
 {page==='Games'&&<section className="panel"><h2>🎮 Games</h2><p>Coming later!</p></section>}
 {data&&page==='Profile'&&<>
 <section className="panel profile-section"><div className="greeting"><Art className="profile-art" emoji={current?.emoji||'🌱'} media={current?.avatar_media_id}/><h2>My profile</h2></div><form className="item-form" onSubmit={e=>{e.preventDefault();void mutate('/profile',{name:profileName},'Name saved.');}}><label>Display name<input required maxLength={80} value={profileName} onChange={e=>setProfileName(e.target.value)}/></label><button className="add-item" disabled={busy||!profileName.trim()}>Save name</button></form><h2>Choose an emoji</h2><div className="emoji-grid">{emojis.map(e=><button key={e} disabled={busy} aria-pressed={current?.emoji===e} onClick={()=>void mutate('/profile',{emoji:e,image:null},'Emoji saved.')}>{e}</button>)}</div><label className="upload-label">Upload a profile picture<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void changeImage(file);}}/></label>{current?.avatar_media_id&&<button className="text-action" disabled={busy} onClick={()=>void mutate('/profile',{image:null},'Picture removed.')}>Remove profile picture</button>}
 <h2>Dashboard theme</h2><div className="theme-grid">{(Object.keys(themes) as (keyof typeof themes)[]).map(key=><button key={key} disabled={busy} className={'theme-option '+(theme===key?'active':'')} style={{background:themes[key].bg}} onClick={()=>void mutate('/profile',{theme:key})}><span className="theme-swatch" style={{background:'linear-gradient(125deg,'+themes[key].primary+','+themes[key].secondary+')'}}/>{themes[key].name} {theme===key?'✓':''}</button>)}</div></section>
 {isParent&&child&&<section className="panel profile-section"><h2>Manage {child.display_name}</h2><ChildProfileForm key={child.id} child={child} busy={busy} onSave={(name,emoji)=>mutate('/children/profile',{childId:child.id,name,emoji},'Child profile updated.')}/><p>Child login code: <strong className="login-code">{child.login||'Unavailable'}</strong></p><ChildAccess key={child.id} child={child} busy={busy} onRefresh={()=>setRevision(x=>x+1)}/><button className="add-item" disabled={busy} onClick={()=>setChildMode('reset')}>Set password for child</button><label className="toggle-row"><input type="checkbox" checked={child.require_chore_approval} disabled={busy} onChange={e=>void mutate('/settings',{childId:child.id,requireChoreApproval:e.target.checked})}/> Require chore approval</label><label className="toggle-row"><input type="checkbox" checked={child.require_redemption_approval} disabled={busy} onChange={e=>void mutate('/settings',{childId:child.id,requireRedemptionApproval:e.target.checked})}/> Require reward approval</label><label>Reward currency<select value={child.currency_id} disabled={busy} onChange={e=>void mutate('/settings',{childId:child.id,currencyId:e.target.value})}>{data.currencies.map(c=><option key={c.id} value={c.id}>{currencyName(c)} ({currencyLabel(c)})</option>)}</select></label><BalanceForm busy={busy} currency={currency} onSave={(amount,note,bonus)=>mutate('/balance',{childId:child.id,amount,note,bonus,requestKey:requestKey()},'Balance updated.')}/></section>}
 {isParent&&<section className="panel"><h2>Account security</h2><PasswordForm busy={busy} onSave={(currentPassword,newPassword)=>mutate('/password',{currentPassword,newPassword},'Password changed. Other sessions signed out.')}/></section>}
 {isParent&&<section className="panel"><h2>Reward currencies</h2><CurrencyForm busy={busy} onSave={(name,symbol,kind)=>mutate('/currencies',{name,symbol,kind},'Currency created.')}/></section>}
 <section className="panel"><button className="add-item" disabled={busy} onClick={()=>void logout()}>Sign out / switch account</button><p>Profile, chores and rewards are synced to your Pip account.</p></section></>}
 {task&&<div className="modal-shade" onClick={()=>setSelected(null)}><section className="task-modal" role="dialog" aria-modal="true" aria-label={task.name} onClick={e=>e.stopPropagation()}><button className="close-modal" aria-label="Close" onClick={()=>setSelected(null)}>×</button><div className="modal-icon" style={{background:task.color}}><Art emoji={task.icon||'⭐'} media={task.media_id}/></div><h2>{task.name}</h2><span className="point-pill">+{fmt(task.points)}</span><p>{task.status==='approved'?'You already finished this chore!':task.status==='pending'?'Waiting for parent approval.':task.status==='rejected'?'Try this chore again.':'Finish your chore to earn rewards.'}</p>{!isParent&&<button className="complete-btn" disabled={busy||task.status==='approved'||task.status==='pending'} onClick={async()=>{if(await mutate('/complete',{id:task.id},'Chore submitted!'))setSelected(null);}}>✓ Complete task</button>}</section></div>}
 {adding&&isParent&&data&&(adding==='chore'||child)&&<ItemForm key={adding+(child?.id||'family')} kind={adding} busy={busy} currency={currency} children={data.children} currencies={data.currencies} close={()=>setAdding(null)} onSave={async body=>{const ok=await mutate('/items',{...body,kind:adding,...(adding==='goal'?{childId:child?.id}:{})},'Saved!');if(ok)setAdding(null);return ok;}}/>}
 {childMode&&isParent&&<ChildForm key={childMode} mode={childMode} busy={busy} close={()=>setChildMode(null)} onSave={async(name,emoji,pictures)=>{const ok=childMode==='create'?await mutate('/children',{name,emoji},'Child created. Generate their setup code in Profile.'):await mutate('/children/reset',{childId:child?.id,pictures},'Picture password reset. Previous child sessions signed out.');if(ok){setChildMode(null);setPage('Profile');}return ok;}}/>}
 <nav aria-label="Main navigation">{tabs.map(([name,icon])=><button key={name} aria-current={page===name?'page':undefined} onClick={()=>{setPage(name);setSelected(null);setAdding(null);setNotice('');}}>{name==='Profile'?<Art className="nav-art" emoji={current?.emoji||'🌱'} media={current?.avatar_media_id}/>:<span>{icon}</span>}{name}</button>)}</nav>
 </main>;
}

function ItemForm({kind,busy,currency:initialCurrency,children,currencies,close,onSave}:{kind:ItemKind;busy:boolean;currency?:Currency;children:Child[];currencies:Currency[];close:()=>void;onSave:(body:object)=>Promise<boolean>}){
 const [scope,setScope]=useState<'all'|'selected'>('all'),[childIds,setChildIds]=useState<string[]>([]);
 const targets=scope==='all'?children:children.filter(c=>childIds.includes(c.id));
 const currency=kind==='goal'?initialCurrency:scope==='all'?currencies[0]:currencies.find(c=>c.id===targets[0]?.currency_id)||currencies[0];
 const mixed=kind==='chore'&&targets.some(c=>c.currency_id!==currency?.id);
 const [name,setName]=useState(''),[points,setPoints]=useState(currency?.minor_units?'1.00':kind==='chore'?'100':'500'),[icon,setIcon]=useState(kind==='chore'?'⭐':'🎁'),[color,setColor]=useState(kind==='chore'?'#b6ffcc':'#ffdfb6'),[recurrence,setRecurrence]=useState('daily'),[startsOn,setStartsOn]=useState(''),[endsOn,setEndsOn]=useState(''),[days,setDays]=useState<number[]>([]),[image,setImage]=useState<string>(),[error,setError]=useState('');
 return <div className="modal-shade" onClick={close}><section className="task-modal scroll-modal" role="dialog" aria-modal="true" aria-label={'Add '+kind} onClick={e=>e.stopPropagation()}><button className="close-modal" aria-label="Close" onClick={close}>×</button><h2>Add {kind}</h2><form className="item-form" onSubmit={async e=>{e.preventDefault();setError('');const value=toMinor(points,currency);if(!Number.isSafeInteger(value)||value<=0){setError('Enter a positive reward amount.');return;}if(kind==='chore'&&(mixed||(scope==='selected'&&!childIds.length))){setError('Choose children with the same reward currency.');return;}if(!await onSave({name,points:value,icon,color,recurrence,startsOn,endsOn,days,image,...(kind==='chore'?{scope,childIds}:{})}))setError('Could not save. See the error on the dashboard.');}}>
 {kind==='chore'&&<fieldset className="assignment-options"><legend>Assign to</legend><label className="toggle-row"><input type="radio" name="chore-scope" checked={scope==='all'} onChange={()=>setScope('all')}/> All children (default)</label><p>Includes children added later.</p><label className="toggle-row"><input type="radio" name="chore-scope" checked={scope==='selected'} disabled={!children.length} onChange={()=>setScope('selected')}/> Specific children</label>{scope==='selected'&&children.map(c=><label key={c.id} className="toggle-row"><input type="checkbox" checked={childIds.includes(c.id)} onChange={e=>setChildIds(old=>e.target.checked?[...old,c.id]:old.filter(x=>x!==c.id))}/> {c.emoji} {c.display_name}</label>)}{!children.length&&<p>You can save this chore now. It will be assigned when you add children.</p>}{mixed&&<p className="pip-error">Children use different reward currencies. Choose children with the same currency or create separate chores.</p>}</fieldset>}
 <label>Name<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label><label>{kind==='chore'?'Reward':'Cost'} ({currencyLabel(currency)})<input type="number" min={currency?.minor_units?'0.01':'1'} step={currency?.minor_units?'0.01':'1'} required value={points} onChange={e=>setPoints(e.target.value)}/></label><EmojiChooser label="Emoji" value={icon} onChange={setIcon} initialGroup={kind==='chore'?'Chores':'Rewards'} disabled={busy}/><label>Card color<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label><label>Picture (optional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{try{setImage(await readImage(e.target.files?.[0]));setError('');}catch(e){setError(msg(e));setImage(undefined);}}}/></label>{image&&<img src={image} className="upload-preview" alt="Selected picture"/>}
 {kind==='chore'&&<><label>Repeats<select value={recurrence} onChange={e=>setRecurrence(e.target.value)}><option value="daily">Daily</option><option value="once">Once</option><option value="weekly">Weekly</option><option value="custom">Selected weekdays</option></select></label><label>Starts on (blank = today)<input type="date" value={startsOn} onChange={e=>setStartsOn(e.target.value)}/></label><label>Ends on (optional)<input type="date" value={endsOn} min={startsOn||undefined} onChange={e=>setEndsOn(e.target.value)}/></label>{recurrence==='custom'&&<div className="weekday-grid">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d,i)=><button type="button" aria-pressed={days.includes(i)} key={d} onClick={()=>setDays(old=>old.includes(i)?old.filter(x=>x!==i):[...old,i])}>{d}</button>)}</div>}</>}
 {error&&<p role="alert" className="pip-error">{error}</p>}<button className="complete-btn" disabled={busy||(kind==='chore'&&(mixed||(scope==='selected'&&!childIds.length)||(recurrence==='custom'&&!days.length)))}>Save {kind}</button></form></section></div>;
}
function ChildForm({mode,busy,close,onSave}:{mode:'create'|'reset';busy:boolean;close:()=>void;onSave:(name:string,emoji:string,pictures:string[])=>Promise<boolean>}){
 const [name,setName]=useState(''),[emoji,setEmoji]=useState('🌱'),[sequence,setSequence]=useState<string[]>([]),[confirmSequence,setConfirmSequence]=useState<string[]>([]),[error,setError]=useState('');
 return <div className="modal-shade" onClick={close}><section className="task-modal scroll-modal" role="dialog" aria-modal="true" aria-label={mode==='create'?'Add child':'Reset picture password'} onClick={e=>e.stopPropagation()}><button className="close-modal" aria-label="Close" onClick={close}>×</button><h2>{mode==='create'?'Add child':'Reset picture password'}</h2><form className="item-form" onSubmit={async e=>{e.preventDefault();if(mode==='reset'&&sequence.join('|')!==confirmSequence.join('|')){setError('The picture sequences do not match.');return;}if(!await onSave(name,emoji,sequence))setError('Unable to save. See the dashboard error.');}}>
 {mode==='create'&&<><label>Child display name<input value={name} required maxLength={80} onChange={e=>setName(e.target.value)}/></label><EmojiChooser label="Profile emoji" value={emoji} onChange={setEmoji} required disabled={busy}/></>}
 {mode==='create'?<p>Your child will choose their own pictures on their device.</p>:<><strong>Picture password</strong><PicturePicker value={sequence} onChange={setSequence} showPictures/><strong>Confirm the same three pictures</strong><PicturePicker value={confirmSequence} onChange={setConfirmSequence} showPictures/></>}{error&&<p role="alert" className="pip-error">{error}</p>}<button className="complete-btn" disabled={busy||(mode==='reset'&&(sequence.length!==3||confirmSequence.length!==3))}>{mode==='create'?'Create child':'Save new password'}</button></form></section></div>;
}
function BalanceForm({busy,currency,onSave}:{busy:boolean;currency?:Currency;onSave:(amount:number,note:string,bonus:boolean)=>Promise<boolean>}){
 const [amount,setAmount]=useState(''),[note,setNote]=useState(''),[bonus,setBonus]=useState(false);
 return <form className="item-form" onSubmit={async e=>{e.preventDefault();if(await onSave(toMinor(amount,currency),note,bonus)){setAmount('');setNote('');}}}><h2>Adjust balance</h2><label>Amount (negative to subtract)<input required type="number" step={currency?.minor_units?'0.01':'1'} value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Reason<input maxLength={200} value={note} onChange={e=>setNote(e.target.value)}/></label><label className="toggle-row"><input type="checkbox" checked={bonus} onChange={e=>setBonus(e.target.checked)}/> Count a positive adjustment as a bonus</label><button className="add-item" disabled={busy||!Number(amount)}>Save adjustment</button></form>;
}
function CurrencyForm({busy,onSave}:{busy:boolean;onSave:(name:string,symbol:string,kind:string)=>Promise<boolean>}){
 const [name,setName]=useState(''),[symbol,setSymbol]=useState(''),[kind,setKind]=useState('token');
 return <form className="item-form" onSubmit={async e=>{e.preventDefault();if(await onSave(name,symbol,kind)){setName('');setSymbol('');}}}><label>Name<input required value={name} maxLength={40} onChange={e=>setName(e.target.value)} placeholder="Stars"/></label><EmojiChooser label="Reward currency symbol" value={symbol} onChange={setSymbol} maxLength={8} initialGroup="Currency" required disabled={busy}/><label>Type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="token">Custom token</option><option value="money">Money</option></select></label><button className="add-item" disabled={busy}>Create currency</button></form>;
}

function ChildProfileForm({child,busy,onSave}:{child:Child;busy:boolean;onSave:(name:string,emoji:string)=>Promise<boolean>}){
 const [name,setName]=useState(child.display_name),[emoji,setEmoji]=useState(child.emoji);
 useEffect(()=>{setName(child.display_name);setEmoji(child.emoji);},[child.display_name,child.emoji]);
 return <form className="item-form" onSubmit={e=>{e.preventDefault();void onSave(name,emoji);}}><label>Child name<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><EmojiChooser label="Profile emoji" value={emoji} onChange={setEmoji} required disabled={busy}/><button className="add-item" disabled={busy}>Save child profile</button></form>;
}
function PasswordForm({busy,onSave}:{busy:boolean;onSave:(current:string,next:string)=>Promise<boolean>}){
 const [current,setCurrent]=useState(''),[next,setNext]=useState(''),[confirm,setConfirm]=useState('');
 return <form className="item-form" onSubmit={async e=>{e.preventDefault();if(next===confirm&&await onSave(current,next)){setCurrent('');setNext('');setConfirm('');}}}><label>Current password<input type="password" required autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)}/></label><label>New password<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={next} onChange={e=>setNext(e.target.value)}/></label><label>Confirm new password<input type="password" required autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>{confirm&&confirm!==next&&<p>Passwords must match.</p>}<button className="add-item" disabled={busy||next!==confirm||next.length<12}>Change password</button></form>;
}
,'¢','£','€']}
];
function EmojiChooser({label,value,onChange,maxLength=32,initialGroup='Favorites',required=false,disabled=false}:{label:string;value:string;onChange:(v:string)=>void;maxLength?:number;initialGroup?:string;required?:boolean;disabled?:boolean}){
 const [open,setOpen]=useState(false),[group,setGroup]=useState(initialGroup);
 const options=emojiGroups.find(g=>g.name===group)?.items||emojiGroups[0].items;
 return <fieldset className="emoji-chooser" disabled={disabled}><legend>{label}</legend>
 <div className="emoji-chooser-summary"><span className="emoji-chooser-current" aria-label={value?'Selected '+value:'Nothing selected'}>{value||'＋'}</span><button type="button" className="emoji-chooser-trigger" aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?'Close picker':'Choose '+(maxLength===8?'symbol':'emoji')} {open?'▴':'▾'}</button></div>
 {open&&<div className="emoji-chooser-panel"><div className="emoji-chooser-tabs" aria-label="Emoji categories">{emojiGroups.map(g=><button key={g.name} type="button" aria-pressed={group===g.name} onClick={()=>setGroup(g.name)}>{g.name}</button>)}</div><div className="emoji-grid">{options.filter(e=>e.length<=maxLength).map(e=><button type="button" key={e} aria-label={'Choose '+e} aria-pressed={value===e} onClick={()=>{onChange(e);setOpen(false);}}>{e}</button>)}</div></div>}
 <label className="emoji-chooser-custom">Or enter a custom {maxLength===8?'symbol':'emoji'}<input required={required} maxLength={maxLength} value={value} onChange={e=>onChange(e.target.value)} placeholder={maxLength===8?'⭐':'🌈'}/></label></fieldset>;
}
function PicturePicker({value,onChange,length=3,showPictures=false}:{value:string[];onChange:(v:string[])=>void;length?:3|6;showPictures?:boolean}){
 return <div className="picture-picker"><p>Tap {length===3?'three':'six'} pictures in order.</p><div className="picture-slots" aria-label={value.length+' of '+length+' pictures selected'}>{Array.from({length},(_,i)=><span className={value[i]?'filled':''} key={i}>{value[i]?(showPictures?value[i]:'✓'):i+1}</span>)}</div><div className="emoji-grid">{pictures.map(p=><button type="button" key={p} aria-label={'Choose '+p} disabled={value.length>=length} onClick={()=>onChange([...value,p])}>{p}</button>)}</div><div className="form-actions"><button type="button" disabled={!value.length} onClick={()=>onChange(value.slice(0,-1))}>Undo</button><button type="button" disabled={!value.length} onClick={()=>onChange([])}>Clear</button></div></div>;
}
function rememberedChildCode(){try{return localStorage.getItem('pip.childLoginCode')||'';}catch{return '';}}
function rememberChildCode(code:string){try{if(code)localStorage.setItem('pip.childLoginCode',code);else localStorage.removeItem('pip.childLoginCode');}catch{}}
function Recovery({resetToken,onClose}:{resetToken:string|null;onClose:()=>void}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent){
  e.preventDefault();setError('');setNotice('');
  if(resetToken&&password!==confirm){setError('Passwords must match.');return;}
  setBusy(true);
  try{if(resetToken){await request('/reset-password',{token:resetToken,password});setPassword('');setConfirm('');setNotice('Password changed. Sign in with your new password.');}else{const result=await request<{message:string}>('/forgot-password',{email});setNotice(result.message);}}
  catch(e){setError(msg(e));}finally{setBusy(false);}
 }
 return <main className="pip-shell login-shell"><header className="pip-header"><h1>Pip<span>.</span></h1></header><section className="panel"><h2>{resetToken?'Choose a new password':'Forgot your password?'}</h2><p>{resetToken?'Enter a new parent password.':'Enter your parent account email to request a reset link.'}</p>
 {!notice&&<form className="item-form" onSubmit={submit}>{resetToken?<><label>New password<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm password<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label></>:<label>Email<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>}{error&&<p className="pip-error" role="alert">{error}</p>}<button className="complete-btn" disabled={busy}>{busy?'Please wait…':resetToken?'Reset password':'Send reset link'}</button></form>}
 {notice&&<p className="pip-notice" role="status">{notice}</p>}<button className="text-action" onClick={onClose}>Back to sign in</button></section></main>;
}
function ChildSetup({onLogin,onClose}:{onLogin:()=>Promise<void>;onClose:()=>void}){
 const [code,setCode]=useState(''),[sequence,setSequence]=useState<string[]>([]),[confirmation,setConfirmation]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();setError('');if(sequence.join('|')!==confirmation.join('|')){setError('Choose the same three pictures again.');return;}
 setBusy(true);try{const data=await request<{login:string}>('/child-setup',{code,pictures:sequence});rememberChildCode(data.login);await onLogin();}catch(e){setError(msg(e));}finally{setBusy(false);}}
 return <main className="pip-shell login-shell"><header className="pip-header"><h1>Pip<span>.</span></h1></header><section className="panel"><h2>Choose your picture password!</h2><form className="item-form" onSubmit={submit}><label>One-time setup code from your parent<input required autoCapitalize="none" spellCheck={false} autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} /></label><PicturePicker value={sequence} onChange={setSequence} showPictures/><strong>Choose the same pictures again</strong><PicturePicker value={confirmation} onChange={setConfirmation} showPictures/>{error&&<p className="pip-error" role="alert">{error}</p>}<button className="complete-btn" disabled={busy||sequence.length!==3||confirmation.length!==3}>{busy?'Saving…':'Start using Pip!'}</button></form><button className="text-action" onClick={onClose}>Back to sign in</button></section></main>;
}
function ChildAccess({child,onRefresh,busy}:{child:Child;onRefresh:()=>void;busy:boolean}){
 const [code,setCode]=useState(''),[show,setShow]=useState(false),[parentPassword,setParentPassword]=useState(''),[revealed,setRevealed]=useState<string[]>([]),[error,setError]=useState(''),[working,setWorking]=useState(false);
 useEffect(()=>{if(!revealed.length)return;const timer=window.setTimeout(()=>{setRevealed([]);setShow(false);},30000);return()=>window.clearTimeout(timer);},[revealed]);
 async function generate(){if(!child.setup_pending&&!confirm('Let this child choose a new password? Their previous login will stop working.'))return;setWorking(true);setError('');setRevealed([]);setShow(false);setParentPassword('');try{const result=await request<{code:string}>('/children/setup-code',{childId:child.id});setCode(result.code);onRefresh();}catch(e){setError(msg(e));}finally{setWorking(false);}}
 async function reveal(e:FormEvent){e.preventDefault();setWorking(true);setError('');try{const result=await request<{pictures:string[]}>('/children/reveal-picture',{childId:child.id,parentPassword});setRevealed(result.pictures);}catch(e){setError(msg(e));}finally{setParentPassword('');setWorking(false);}}
 return <div className="child-access"><p>{child.setup_pending?'Waiting for child to choose a password.':'Picture password is set.'}</p><button className="add-item" disabled={busy||working} onClick={()=>void generate()}>{child.setup_pending?'Generate setup code':'Let child choose a new password'}</button>{code&&child.setup_pending&&<div className="panel"><p>On the child’s tablet, select Child → Set up my account. Enter this one-time code (expires in 24 hours):</p><strong className="login-code" style={{userSelect:'all'}}>{code}</strong></div>}
 {!child.setup_pending&&<><button className="text-action" disabled={busy||working} onClick={()=>{setShow(!show);setRevealed([]);setParentPassword('');setError('');}}>{show?'Hide picture password':'Show picture password'}</button>{show&&(!revealed.length?<form className="item-form" onSubmit={reveal}><label>Confirm your parent password<input type="password" required autoComplete="current-password" value={parentPassword} onChange={e=>setParentPassword(e.target.value)}/></label><button className="add-item" disabled={working}>Reveal pictures</button></form>:<div className="picture-slots" aria-label="Child picture password">{revealed.map((p,i)=><span key={i} style={{fontSize:30,width:42}}>{p}</span>)}</div>)}</>}
 {error&&<p className="pip-error" role="alert">{error}</p>}</div>;
}
function Login({onLogin,onForgot}:{onLogin:()=>Promise<void>;onForgot:()=>void}){
 const [setup,setSetup]=useState(false);
 const [mode,setMode]=useState<'parent'|'child'|'register'>(()=>rememberedChildCode()?'child':'parent');
 const [pictureLength,setPictureLength]=useState<3|6>(3),[remember,setRemember]=useState(()=>!!rememberedChildCode());
 const [login,setLogin]=useState(()=>rememberedChildCode()),[password,setPassword]=useState(''),[name,setName]=useState(''),[family,setFamily]=useState('');
 const [sequence,setSequence]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 function changeMode(m:typeof mode){setMode(m);setPassword('');setSequence([]);setPictureLength(3);setLogin(m==='child'?rememberedChildCode():'');setError('');}
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{
 if(mode==='register')await request('/register',{email:login,password,name,family});
 else {await request('/login',{role:mode,login,password,pictures:sequence});if(mode==='child')rememberChildCode(remember?login.trim().toLowerCase():'');}
 setPassword('');setSequence([]);await onLogin();
 }catch(e){setError(msg(e));setSequence([]);}finally{setBusy(false);}}
 if(setup)return <ChildSetup onLogin={onLogin} onClose={()=>setSetup(false)}/>;
 return <main className="pip-shell login-shell"><header className="pip-header"><h1>Pip<span>.</span></h1></header><section className="hero"><h2>Little steps. Big rewards.</h2><p>A place to grow, earn and play.</p></section><section className="panel">
 <div className="mode-buttons"><button className={mode==='parent'?'chosen':''} onClick={()=>changeMode('parent')}>Parent</button><button className={mode==='child'?'chosen':''} onClick={()=>changeMode('child')}>Child</button></div>
 <h2>{mode==='register'?'Create your family':mode==='child'?'Picture login':'Parent login'}</h2>
 <form className="item-form" onSubmit={submit}>
 {mode==='register'&&<><label>Your name<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label>Family name<input required maxLength={80} value={family} onChange={e=>setFamily(e.target.value)}/></label></>}
 <label>{mode==='child'?'Your login code':'Email'}<input type={mode==='child'?'text':'email'} autoComplete="username" autoCapitalize="none" spellCheck={false} required value={login} onChange={e=>setLogin(e.target.value)} placeholder={mode==='child'?'Ask your parent for your code':'you@example.com'}/></label>
 {mode==='child'?<><label className="toggle-row"><input type="checkbox" checked={remember} onChange={e=>{setRemember(e.target.checked);if(!e.target.checked)rememberChildCode('');}}/> Remember my login code on this device</label><PicturePicker value={sequence} onChange={setSequence} length={pictureLength}/><button type="button" className="text-action" onClick={()=>{setPictureLength(pictureLength===3?6:3);setSequence([]);setError('');}}>{pictureLength===3?'My old password has six pictures':'Use three pictures instead'}</button></>:<label>Password<input type="password" autoComplete={mode==='register'?'new-password':'current-password'} required minLength={mode==='register'?12:undefined} maxLength={256} value={password} onChange={e=>setPassword(e.target.value)} placeholder={mode==='register'?'At least 12 characters':''}/></label>}
 {error&&<p role="alert" className="pip-error">{error}</p>}
 <button className="complete-btn" disabled={busy||(mode==='child'&&sequence.length!==pictureLength)}>{busy?'Please wait…':mode==='register'?'Create family':'Sign in'}</button>
 </form>
 {mode==='child'&&<button className="text-action" onClick={()=>setSetup(true)}>Set up my account</button>}
 {mode==='parent'&&<button className="text-action" onClick={onForgot}>Forgot password?</button>}
 {mode!=='child'&&<button className="text-action" onClick={()=>changeMode(mode==='register'?'parent':'register')}>{mode==='register'?'Already have an account? Sign in':'New to Pip? Create a family'}</button>}
 </section></main>;
}

export default function App(){
 const [resetToken,setResetToken]=useState<string|null>(()=>new URLSearchParams(window.location.hash.slice(1)).get('reset'));
 const [forgot,setForgot]=useState(false);
 useEffect(()=>{if(window.location.hash.startsWith('#reset='))window.history.replaceState(null,'',window.location.pathname+window.location.search);},[]);

 const [user,setUser]=useState<Profile|null>(null),[checking,setChecking]=useState(true),[startupError,setStartupError]=useState('');
 const [data,setData]=useState<Dashboard|null>(null),[page,setPage]=useState<Page>('Home'),[selectedChild,setSelectedChild]=useState('');
 const [revision,setRevision]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [selected,setSelected]=useState<string|null>(null),[adding,setAdding]=useState<ItemKind|null>(null);
 const [childMode,setChildMode]=useState<'create'|'reset'|null>(null),[profileName,setProfileName]=useState('');
 const locked=useRef(false);
 const isParent=user?.role==='parent';
 const current=data?.user||user;
 const theme=current?.theme||'lavender';
 const colors=themes[theme as keyof typeof themes]||themes.lavender;
 const child=data?.child;
 const currency=data?.currency;
 const chores=data?.chores||[],goals=data?.goals||[],choreLibrary=data?.choreLibrary||[];
 const task=chores.find(c=>c.id===selected);
 const done=chores.filter(c=>c.status==='approved'||c.status==='pending');
 const now=new Date();
 const greeting=now.getHours()<12?'Good morning':now.getHours()<18?'Good afternoon':'Good evening';
 const fmt=(v:number)=>format(v,currency);

 async function checkSession(){
  try{setStartupError('');const s=await request<{user:Profile|null}>('/session');setUser(s.user);setData(null);setSelectedChild('');setPage('Home');}
  catch(e){setStartupError(msg(e));throw e;}finally{setChecking(false);}
 }
 useEffect(()=>{void checkSession().catch(()=>{});},[]);
 useEffect(()=>{
  if(!user)return;
  const controller=new AbortController();let running=false;
  async function refresh(){
   if(running||controller.signal.aborted||locked.current)return;
   running=true;
   try{const next=await request<Dashboard>('/dashboard'+(selectedChild?'?child='+encodeURIComponent(selectedChild):''),undefined,controller.signal);if(!controller.signal.aborted){setData(next);}}
   catch(e){if(!controller.signal.aborted){if((e as {status?:number}).status===401){setUser(null);setData(null);}else setError(msg(e));}}
   finally{running=false;}
  }
  void refresh();const timer=window.setInterval(refresh,5000);
  const focus=()=>{if(document.visibilityState==='visible')void refresh();};
  window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  return()=>{controller.abort();window.clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
 },[user?.id,selectedChild,revision]);
 useEffect(()=>{setProfileName(current?.display_name||'');},[current?.id,current?.display_name]);
 async function mutate(path:string,body:object,success?:string):Promise<boolean>{
  if(locked.current)return false;
  locked.current=true;setBusy(true);setError('');setNotice('');
  try{const result=await request<{id?:string}>(path,body);if(path==='/children'&&result.id){setSelectedChild(result.id);setData(null);}if(success)setNotice(success);return true;}
  catch(e){if((e as {status?:number}).status===401){setUser(null);setData(null);}setError(msg(e));return false;}
  finally{locked.current=false;setBusy(false);setRevision(x=>x+1);}
 }
 async function logout(){if(await mutate('/logout',{})){setUser(null);setData(null);setPage('Home');setSelectedChild('');setSelected(null);setAdding(null);setChildMode(null);setNotice('');}}
 function chooseChild(id:string){setSelectedChild(id);setData(null);setSelected(null);setAdding(null);setChildMode(null);setNotice('');setError('');}
 async function archive(kind:ItemKind,id:string){if(!child||!confirm('Remove this '+kind+'? Earned rewards and history will be preserved.'))return;await mutate('/items/archive',{kind,id,childId:child.id},'Removed.');}
 async function redeem(g:Item){if(!confirm('Request '+g.name+' for '+fmt(g.points)+'?'))return;await mutate('/redeem',{id:g.id,requestKey:requestKey()},'Reward requested!');}
 async function changeImage(file?:File|null){try{const image=await readImage(file);if(image)await mutate('/profile',{image},'Profile picture saved.');}catch(e){setError(msg(e));}}
 async function archiveFamilyChore(id:string){if(!confirm('Remove this chore for everyone it is assigned to? Earned stars and history will be preserved.'))return;await mutate('/chores/archive',{id},'Chore removed.');}
 function familyChoreGrid(){return <div className="task-grid">{choreLibrary.map(c=><div className="editable-card" key={c.id}><article className="task-card" style={{background:c.color}}><Art className="task-icon" emoji={c.icon||'⭐'} media={c.media_id}/><strong>{c.name}</strong><span className="point-pill">+{format(c.points,data?.currencies.find(x=>x.id===c.currency_id))}</span><small>{c.all_children?'All children (including new children)':c.assigned_names?.join(', ')||'No active children'}</small><small>{c.recurrence} · {c.starts_on}</small></article><button className="delete-item" aria-label={'Remove '+c.name+' for everyone'} disabled={busy} onClick={()=>void archiveFamilyChore(c.id)}>🗑️</button></div>)}</div>;}
 function taskGrid(){return <div className="task-grid">{chores.map(c=><div className="editable-card" key={c.id}><button className="task-card" style={{background:c.color}} onClick={()=>setSelected(c.id)}><Art className="task-icon" emoji={c.icon||'⭐'} media={c.media_id}/><strong>{c.name}</strong><span className="point-pill">{c.status==='approved'?'✓ Done':c.status==='pending'?'⏳ Waiting':c.status==='rejected'?'Try again':'+'+fmt(c.points)}</span>{isParent&&<small>{c.recurrence} · {c.starts_on}</small>}</button>{isParent&&<button className="delete-item" aria-label={'Remove '+c.name} disabled={busy} onClick={()=>void archive('chore',c.id)}>🗑️</button>}</div>)}</div>;}
 function approvals(){return <section className="panel"><h2>Approvals</h2>{!data?.pending.length&&!data?.redemptions.some(r=>r.status==='pending'||r.status==='approved')&&<p>All caught up!</p>}{data?.pending.map(x=><div className="manage-row" key={x.id}><div><strong>{x.name}</strong><p>{x.day} · {fmt(x.points)}</p></div><div className="form-actions"><button disabled={busy} onClick={()=>void mutate('/review',{id:x.id,approve:true},'Approved.')}>✓</button><button disabled={busy} onClick={()=>void mutate('/review',{id:x.id,approve:false},'Rejected.')}>✕</button></div></div>)}{data?.redemptions.filter(x=>x.status==='pending'||x.status==='approved').map(x=><div className="manage-row" key={x.id}><div><strong>🎁 {x.name}</strong><p>{format(x.points,{id:'',name:'',kind:'',symbol:x.symbol,minor_units:x.minor_units})} · {x.status}</p></div><div className="form-actions">{x.status==='pending'?<><button disabled={busy} onClick={()=>void mutate('/redemptions/review',{id:x.id,action:'approve'},'Approved.')}>✓</button><button disabled={busy} onClick={()=>void mutate('/redemptions/review',{id:x.id,action:'reject'},'Refunded.')}>✕</button></>:<button disabled={busy} onClick={()=>void mutate('/redemptions/review',{id:x.id,action:'fulfill'},'Delivered.')}>Delivered</button>}</div></div>)}</section>;}
 useEffect(()=>{const root=document.documentElement;root.style.setProperty('--pip-primary',colors.primary);root.style.setProperty('--pip-secondary',colors.secondary);root.style.setProperty('--pip-bg',colors.bg);return()=>{root.style.removeProperty('--pip-primary');root.style.removeProperty('--pip-secondary');root.style.removeProperty('--pip-bg');};},[colors.primary,colors.secondary,colors.bg]);
 const vars={'--pip-primary':colors.primary,'--pip-secondary':colors.secondary,'--pip-bg':colors.bg} as CSSProperties;
 if(checking||startupError)return <main className="pip-shell"><h1>Pip.</h1><section className="panel">{startupError?<><p role="alert">{startupError}</p><button className="add-item" onClick={()=>{setChecking(true);void checkSession().catch(()=>{});}}>Retry connection</button></>:<p>Connecting to Pip…</p>}</section></main>;
 if(resetToken||forgot)return <Recovery resetToken={resetToken} onClose={()=>{setResetToken(null);setForgot(false);setUser(null);setData(null);void checkSession().catch(()=>{});}}/>;
 if(!user)return <Login onLogin={checkSession} onForgot={()=>setForgot(true)}/>;
 return <main className="pip-shell themed-shell" style={vars}>
 <header className="pip-header"><h1>Pip<span>.</span></h1><span className="parent-indicator">{isParent?'Parent':'My Pip'}</span></header>
 {isParent&&<section className="panel child-selector"><label>Managing child <select value={selectedChild||child?.id||''} disabled={busy||!data} onChange={e=>chooseChild(e.target.value)}><option value="" disabled>Choose a child</option>{data?.children.map(c=><option value={c.id} key={c.id}>{c.emoji} {c.display_name}</option>)}</select></label><button className="add-item" disabled={busy} onClick={()=>setChildMode('create')}>＋ Add child</button></section>}
 {error&&<div className="pip-error" role="alert">{error} <button aria-label="Dismiss error" onClick={()=>setError('')}>×</button></div>}
 {notice&&<div className="pip-notice" role="status">{notice}<button aria-label="Dismiss" onClick={()=>setNotice('')}>×</button></div>}
 {!data&&<section className="panel"><p>Loading your family…</p></section>}
 {data&&page==='Home'&&<>
 <section className="hero"><div className="greeting"><Art className="hero-avatar" emoji={current?.emoji||'🌱'} media={current?.avatar_media_id}/><div><small>{isParent?data.family.name:'My Pip'}</small><h2>{greeting}, {current?.display_name}!</h2><p>{now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',timeZone:data.family.timezone})}</p></div></div><div className="balance-grid"><div><span>⭐</span><small>Today {isParent&&child?'· '+child.display_name:''}</small><strong>{fmt(data.today)}</strong></div><div><span aria-hidden="true"><svg width="1.25em" height="1.25em" viewBox="0 0 32 32" style={{display:'block'}}><path d="M25 12c3-1 5 1 4 3-.7 1.4-2.2 1.3-3 .6" fill="none" stroke="#db2777" strokeWidth="1.8" strokeLinecap="round"/><path d="M9 9 7 5c4-.4 6 1.7 7 3" fill="#f9a8d4" stroke="#be185d" strokeWidth="1.4" strokeLinejoin="round"/><path d="M26 15c0 4.1-2.1 7.2-5.4 8.6L20 27h-4l-.6-2.2h-4L11 27H7l-.7-4.8C4.9 21.2 4 19.6 4 18H1.8v-6H6c2-3 5.1-4.6 9.4-4.6C21.5 7.4 26 10.5 26 15Z" fill="#f9a8d4" stroke="#be185d" strokeWidth="1.4" strokeLinejoin="round"/><circle cx="8.3" cy="13.1" r="1.1" fill="#831843"/><path d="M13 10h7" stroke="#9d174d" strokeWidth="1.5" strokeLinecap="round"/><circle cx="16.5" cy="4.5" r="3.5" fill="#facc15" stroke="#a16207" strokeWidth="1.1"/><path d="M16.5 2.8v3.4" stroke="#a16207" strokeWidth="1.1" strokeLinecap="round"/></svg></span><small>Balance</small><strong>{fmt(data.balance)}</strong></div></div><p className="lifetime">Lifetime earned: {fmt(data.lifetime)}</p></section>
 {isParent&&!child?<section className="panel"><h2>Let's get started!</h2><p>Add a child to create their own chores, goals and picture login.</p><button className="add-item" onClick={()=>setChildMode('create')}>Add a child</button></section>:<>
 {isParent?approvals():<section className="progress-card"><div><strong>Today's progress</strong><span>{done.length} of {chores.length} chores</span></div><progress max={Math.max(1,chores.length)} value={done.length}/></section>}
 <section className="task-section"><div className="section-heading"><h2>{isParent?'Assigned chores':'Available tasks'}</h2><button onClick={()=>setPage('Chores')}>View all →</button></div>{chores.length?taskGrid():<p>No chores assigned yet.</p>}</section>
 <section className="panel reward-preview"><span>🎁</span><div><h2>{isParent?'Rewards':'My rewards'}</h2><p>Save {currencyLabel(currency)} for something special.</p></div><button onClick={()=>setPage('Goals')}>Explore →</button></section></>}
 </>}
 {data&&page==='Chores'&&<section className="task-section"><h2>{isParent?'Manage family chores':'My chores'}</h2>{isParent&&<><button className="add-item" disabled={busy} onClick={()=>setAdding('chore')}>＋ Add chore</button><p>Chores can be assigned to everyone or specific children.</p></>}{!(isParent?choreLibrary:chores).length&&<p>No chores yet!</p>}{isParent?familyChoreGrid():taskGrid()}</section>}
 {data&&page==='Goals'&&<section className="task-section"><h2>{isParent?'Manage goals':'My goals'}</h2><p className="goal-intro">Available: {fmt(data.balance)}</p>{isParent&&<button className="add-item" disabled={!child||busy} onClick={()=>setAdding('goal')}>＋ Add goal</button>}{!goals.length&&<p>No active goals yet.</p>}<div className="task-grid">{goals.map(g=><div className="editable-card" key={g.id}><article className="task-card" style={{background:g.color}}><Art className="task-icon" emoji={g.icon||'🎁'} media={g.media_id}/><strong>{g.name}</strong><span className="point-pill">{fmt(g.points)} · {data.balance>=g.points?'Ready':'🔒'}</span><progress max={g.points} value={Math.max(0,Math.min(data.balance,g.points))}/>{!isParent&&<button className="add-item" disabled={busy||data.balance<g.points} onClick={()=>void redeem(g)}>Request reward</button>}</article>{isParent&&<button className="delete-item" disabled={busy} aria-label={'Remove '+g.name} onClick={()=>void archive('goal',g.id)}>🗑️</button>}</div>)}</div>
 {!!data.redemptions.length&&<section className="panel"><h2>Reward history</h2>{data.redemptions.map(r=><div className="manage-row" key={r.id}><span>{r.name} · {format(r.points,{id:'',name:'',kind:'',symbol:r.symbol,minor_units:r.minor_units})}</span><strong>{r.status}</strong></div>)}</section>}{isParent&&approvals()}</section>}
 {page==='Games'&&<section className="panel"><h2>🎮 Games</h2><p>Coming later!</p></section>}
 {data&&page==='Profile'&&<>
 <section className="panel profile-section"><div className="greeting"><Art className="profile-art" emoji={current?.emoji||'🌱'} media={current?.avatar_media_id}/><h2>My profile</h2></div><form className="item-form" onSubmit={e=>{e.preventDefault();void mutate('/profile',{name:profileName},'Name saved.');}}><label>Display name<input required maxLength={80} value={profileName} onChange={e=>setProfileName(e.target.value)}/></label><button className="add-item" disabled={busy||!profileName.trim()}>Save name</button></form><h2>Choose an emoji</h2><div className="emoji-grid">{emojis.map(e=><button key={e} disabled={busy} aria-pressed={current?.emoji===e} onClick={()=>void mutate('/profile',{emoji:e,image:null},'Emoji saved.')}>{e}</button>)}</div><label className="upload-label">Upload a profile picture<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void changeImage(file);}}/></label>{current?.avatar_media_id&&<button className="text-action" disabled={busy} onClick={()=>void mutate('/profile',{image:null},'Picture removed.')}>Remove profile picture</button>}
 <h2>Dashboard theme</h2><div className="theme-grid">{(Object.keys(themes) as (keyof typeof themes)[]).map(key=><button key={key} disabled={busy} className={'theme-option '+(theme===key?'active':'')} style={{background:themes[key].bg}} onClick={()=>void mutate('/profile',{theme:key})}><span className="theme-swatch" style={{background:'linear-gradient(125deg,'+themes[key].primary+','+themes[key].secondary+')'}}/>{themes[key].name} {theme===key?'✓':''}</button>)}</div></section>
 {isParent&&child&&<section className="panel profile-section"><h2>Manage {child.display_name}</h2><ChildProfileForm key={child.id} child={child} busy={busy} onSave={(name,emoji)=>mutate('/children/profile',{childId:child.id,name,emoji},'Child profile updated.')}/><p>Child login code: <strong className="login-code">{child.login||'Unavailable'}</strong></p><ChildAccess key={child.id} child={child} busy={busy} onRefresh={()=>setRevision(x=>x+1)}/><button className="add-item" disabled={busy} onClick={()=>setChildMode('reset')}>Set password for child</button><label className="toggle-row"><input type="checkbox" checked={child.require_chore_approval} disabled={busy} onChange={e=>void mutate('/settings',{childId:child.id,requireChoreApproval:e.target.checked})}/> Require chore approval</label><label className="toggle-row"><input type="checkbox" checked={child.require_redemption_approval} disabled={busy} onChange={e=>void mutate('/settings',{childId:child.id,requireRedemptionApproval:e.target.checked})}/> Require reward approval</label><label>Reward currency<select value={child.currency_id} disabled={busy} onChange={e=>void mutate('/settings',{childId:child.id,currencyId:e.target.value})}>{data.currencies.map(c=><option key={c.id} value={c.id}>{currencyName(c)} ({currencyLabel(c)})</option>)}</select></label><BalanceForm busy={busy} currency={currency} onSave={(amount,note,bonus)=>mutate('/balance',{childId:child.id,amount,note,bonus,requestKey:requestKey()},'Balance updated.')}/></section>}
 {isParent&&<section className="panel"><h2>Account security</h2><PasswordForm busy={busy} onSave={(currentPassword,newPassword)=>mutate('/password',{currentPassword,newPassword},'Password changed. Other sessions signed out.')}/></section>}
 {isParent&&<section className="panel"><h2>Reward currencies</h2><CurrencyForm busy={busy} onSave={(name,symbol,kind)=>mutate('/currencies',{name,symbol,kind},'Currency created.')}/></section>}
 <section className="panel"><button className="add-item" disabled={busy} onClick={()=>void logout()}>Sign out / switch account</button><p>Profile, chores and rewards are synced to your Pip account.</p></section></>}
 {task&&<div className="modal-shade" onClick={()=>setSelected(null)}><section className="task-modal" role="dialog" aria-modal="true" aria-label={task.name} onClick={e=>e.stopPropagation()}><button className="close-modal" aria-label="Close" onClick={()=>setSelected(null)}>×</button><div className="modal-icon" style={{background:task.color}}><Art emoji={task.icon||'⭐'} media={task.media_id}/></div><h2>{task.name}</h2><span className="point-pill">+{fmt(task.points)}</span><p>{task.status==='approved'?'You already finished this chore!':task.status==='pending'?'Waiting for parent approval.':task.status==='rejected'?'Try this chore again.':'Finish your chore to earn rewards.'}</p>{!isParent&&<button className="complete-btn" disabled={busy||task.status==='approved'||task.status==='pending'} onClick={async()=>{if(await mutate('/complete',{id:task.id},'Chore submitted!'))setSelected(null);}}>✓ Complete task</button>}</section></div>}
 {adding&&isParent&&data&&(adding==='chore'||child)&&<ItemForm key={adding+(child?.id||'family')} kind={adding} busy={busy} currency={currency} children={data.children} currencies={data.currencies} close={()=>setAdding(null)} onSave={async body=>{const ok=await mutate('/items',{...body,kind:adding,...(adding==='goal'?{childId:child?.id}:{})},'Saved!');if(ok)setAdding(null);return ok;}}/>}
 {childMode&&isParent&&<ChildForm key={childMode} mode={childMode} busy={busy} close={()=>setChildMode(null)} onSave={async(name,emoji,pictures)=>{const ok=childMode==='create'?await mutate('/children',{name,emoji},'Child created. Generate their setup code in Profile.'):await mutate('/children/reset',{childId:child?.id,pictures},'Picture password reset. Previous child sessions signed out.');if(ok){setChildMode(null);setPage('Profile');}return ok;}}/>}
 <nav aria-label="Main navigation">{tabs.map(([name,icon])=><button key={name} aria-current={page===name?'page':undefined} onClick={()=>{setPage(name);setSelected(null);setAdding(null);setNotice('');}}>{name==='Profile'?<Art className="nav-art" emoji={current?.emoji||'🌱'} media={current?.avatar_media_id}/>:<span>{icon}</span>}{name}</button>)}</nav>
 </main>;
}

function ItemForm({kind,busy,currency:initialCurrency,children,currencies,close,onSave}:{kind:ItemKind;busy:boolean;currency?:Currency;children:Child[];currencies:Currency[];close:()=>void;onSave:(body:object)=>Promise<boolean>}){
 const [scope,setScope]=useState<'all'|'selected'>('all'),[childIds,setChildIds]=useState<string[]>([]);
 const targets=scope==='all'?children:children.filter(c=>childIds.includes(c.id));
 const currency=kind==='goal'?initialCurrency:scope==='all'?currencies[0]:currencies.find(c=>c.id===targets[0]?.currency_id)||currencies[0];
 const mixed=kind==='chore'&&targets.some(c=>c.currency_id!==currency?.id);
 const [name,setName]=useState(''),[points,setPoints]=useState(currency?.minor_units?'1.00':kind==='chore'?'100':'500'),[icon,setIcon]=useState(kind==='chore'?'⭐':'🎁'),[color,setColor]=useState(kind==='chore'?'#b6ffcc':'#ffdfb6'),[recurrence,setRecurrence]=useState('daily'),[startsOn,setStartsOn]=useState(''),[endsOn,setEndsOn]=useState(''),[days,setDays]=useState<number[]>([]),[image,setImage]=useState<string>(),[error,setError]=useState('');
 return <div className="modal-shade" onClick={close}><section className="task-modal scroll-modal" role="dialog" aria-modal="true" aria-label={'Add '+kind} onClick={e=>e.stopPropagation()}><button className="close-modal" aria-label="Close" onClick={close}>×</button><h2>Add {kind}</h2><form className="item-form" onSubmit={async e=>{e.preventDefault();setError('');const value=toMinor(points,currency);if(!Number.isSafeInteger(value)||value<=0){setError('Enter a positive reward amount.');return;}if(kind==='chore'&&(mixed||(scope==='selected'&&!childIds.length))){setError('Choose children with the same reward currency.');return;}if(!await onSave({name,points:value,icon,color,recurrence,startsOn,endsOn,days,image,...(kind==='chore'?{scope,childIds}:{})}))setError('Could not save. See the error on the dashboard.');}}>
 {kind==='chore'&&<fieldset className="assignment-options"><legend>Assign to</legend><label className="toggle-row"><input type="radio" name="chore-scope" checked={scope==='all'} onChange={()=>setScope('all')}/> All children (default)</label><p>Includes children added later.</p><label className="toggle-row"><input type="radio" name="chore-scope" checked={scope==='selected'} disabled={!children.length} onChange={()=>setScope('selected')}/> Specific children</label>{scope==='selected'&&children.map(c=><label key={c.id} className="toggle-row"><input type="checkbox" checked={childIds.includes(c.id)} onChange={e=>setChildIds(old=>e.target.checked?[...old,c.id]:old.filter(x=>x!==c.id))}/> {c.emoji} {c.display_name}</label>)}{!children.length&&<p>You can save this chore now. It will be assigned when you add children.</p>}{mixed&&<p className="pip-error">Children use different reward currencies. Choose children with the same currency or create separate chores.</p>}</fieldset>}
 <label>Name<input required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label><label>{kind==='chore'?'Reward':'Cost'} ({currencyLabel(currency)})<input type="number" min={currency?.minor_units?'0.01':'1'} step={currency?.minor_units?'0.01':'1'} required value={points} onChange={e=>setPoints(e.target.value)}/></label><label>Emoji<input maxLength={32} value={icon} onChange={e=>setIcon(e.target.value)}/></label><label>Card color<input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label><label>Picture (optional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e=>{try{setImage(await readImage(e.target.files?.[0]));setError('');}catch(e){setError(msg(e));setImage(undefined);}}}/></label>{image&&<img src={image} className="upload-preview" alt="Selected picture"/>}
 {kind==='chore'&&<><label>Repeats<select value={recurrence} onChange={e=>setRecurrence(e.target.value)}><option value="daily">Daily</option><option value="once">Once</option><option value="weekly">Weekly</option><option value="custom">Selected weekdays</option></select></label><label>Starts on (blank = today)<input type="date" value={startsOn} onChange={e=>setStartsOn(e.target.value)}/></label><label>Ends on (optional)<input type="date" value={endsOn} min={startsOn||undefined} onChange={e=>setEndsOn(e.target.value)}/></label>{recurrence==='custom'&&<div className="weekday-grid">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d,i)=><button type="button" aria-pressed={days.includes(i)} key={d} onClick={()=>setDays(old=>old.includes(i)?old.filter(x=>x!==i):[...old,i])}>{d}</button>)}</div>}</>}
 {error&&<p role="alert" className="pip-error">{error}</p>}<button className="complete-btn" disabled={busy||(kind==='chore'&&(mixed||(scope==='selected'&&!childIds.length)||(recurrence==='custom'&&!days.length)))}>Save {kind}</button></form></section></div>;
}
function ChildForm({mode,busy,close,onSave}:{mode:'create'|'reset';busy:boolean;close:()=>void;onSave:(name:string,emoji:string,pictures:string[])=>Promise<boolean>}){
 const [name,setName]=useState(''),[emoji,setEmoji]=useState('🌱'),[sequence,setSequence]=useState<string[]>([]),[confirmSequence,setConfirmSequence]=useState<string[]>([]),[error,setError]=useState('');
 return <div className="modal-shade" onClick={close}><section className="task-modal scroll-modal" role="dialog" aria-modal="true" aria-label={mode==='create'?'Add child':'Reset picture password'} onClick={e=>e.stopPropagation()}><button className="close-modal" aria-label="Close" onClick={close}>×</button><h2>{mode==='create'?'Add child':'Reset picture password'}</h2><form className="item-form" onSubmit={async e=>{e.preventDefault();if(mode==='reset'&&sequence.join('|')!==confirmSequence.join('|')){setError('The picture sequences do not match.');return;}if(!await onSave(name,emoji,sequence))setError('Unable to save. See the dashboard error.');}}>
 {mode==='create'&&<><label>Child display name<input value={name} required maxLength={80} onChange={e=>setName(e.target.value)}/></label><label>Profile emoji<input value={emoji} maxLength={32} required onChange={e=>setEmoji(e.target.value)}/></label></>}
 {mode==='create'?<p>Your child will choose their own pictures on their device.</p>:<><strong>Picture password</strong><PicturePicker value={sequence} onChange={setSequence} showPictures/><strong>Confirm the same three pictures</strong><PicturePicker value={confirmSequence} onChange={setConfirmSequence} showPictures/></>}{error&&<p role="alert" className="pip-error">{error}</p>}<button className="complete-btn" disabled={busy||(mode==='reset'&&(sequence.length!==3||confirmSequence.length!==3))}>{mode==='create'?'Create child':'Save new password'}</button></form></section></div>;
}
function BalanceForm({busy,currency,onSave}:{busy:boolean;currency?:Currency;onSave:(amount:number,note:string,bonus:boolean)=>Promise<boolean>}){
 const [amount,setAmount]=useState(''),[note,setNote]=useState(''),[bonus,setBonus]=useState(false);
 return <form className="item-form" onSubmit={async e=>{e.preventDefault();if(await onSave(toMinor(amount,currency),note,bonus)){setAmount('');setNote('');}}}><h2>Adjust balance</h2><label>Amount (negative to subtract)<input required type="number" step={currency?.minor_units?'0.01':'1'} value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Reason<input maxLength={200} value={note} onChange={e=>setNote(e.target.value)}/></label><label className="toggle-row"><input type="checkbox" checked={bonus} onChange={e=>setBonus(e.target.checked)}/> Count a positive adjustment as a bonus</label><button className="add-item" disabled={busy||!Number(amount)}>Save adjustment</button></form>;
}
function CurrencyForm({busy,onSave}:{busy:boolean;onSave:(name:string,symbol:string,kind:string)=>Promise<boolean>}){
 const [name,setName]=useState(''),[symbol,setSymbol]=useState(''),[kind,setKind]=useState('token');
 return <form className="item-form" onSubmit={async e=>{e.preventDefault();if(await onSave(name,symbol,kind)){setName('');setSymbol('');}}}><label>Name<input required value={name} maxLength={40} onChange={e=>setName(e.target.value)} placeholder="Stars"/></label><label>Symbol<input required value={symbol} maxLength={8} onChange={e=>setSymbol(e.target.value)} placeholder="⭐"/></label><label>Type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="token">Custom token</option><option value="money">Money</option></select></label><button className="add-item" disabled={busy}>Create currency</button></form>;
}

function ChildProfileForm({child,busy,onSave}:{child:Child;busy:boolean;onSave:(name:string,emoji:string)=>Promise<boolean>}){
 const [name,setName]=useState(child.display_name),[emoji,setEmoji]=useState(child.emoji);
 useEffect(()=>{setName(child.display_name);setEmoji(child.emoji);},[child.display_name,child.emoji]);
 return <form className="item-form" onSubmit={e=>{e.preventDefault();void onSave(name,emoji);}}><label>Child name<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label><label>Emoji<input required maxLength={32} value={emoji} onChange={e=>setEmoji(e.target.value)}/></label><button className="add-item" disabled={busy}>Save child profile</button></form>;
}
function PasswordForm({busy,onSave}:{busy:boolean;onSave:(current:string,next:string)=>Promise<boolean>}){
 const [current,setCurrent]=useState(''),[next,setNext]=useState(''),[confirm,setConfirm]=useState('');
 return <form className="item-form" onSubmit={async e=>{e.preventDefault();if(next===confirm&&await onSave(current,next)){setCurrent('');setNext('');setConfirm('');}}}><label>Current password<input type="password" required autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)}/></label><label>New password<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={next} onChange={e=>setNext(e.target.value)}/></label><label>Confirm new password<input type="password" required autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>{confirm&&confirm!==next&&<p>Passwords must match.</p>}<button className="add-item" disabled={busy||next!==confirm||next.length<12}>Change password</button></form>;
}
