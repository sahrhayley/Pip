import {useState} from 'react';
type Page='Home'|'Chores'|'Goals'|'Games';
const tabs:[Page,string][]=[['Home','🏠'],['Chores','🧹'],['Goals','🎁'],['Games','🎮']];
const emojis=['🐱','🦊','🐸','🦄','🐙','🐼','🦋','🌈','🐉','⭐','🍓','🐝'];
const chores=[{id:1,icon:'🛏️',name:'Make your bed',points:100,color:'#a9def5'},{id:2,icon:'📚',name:'Read a book',points:100,color:'#ffdfb6'},{id:3,icon:'🧺',name:'Tidy your room',points:300,color:'#b6ffcc'},{id:4,icon:'🪥',name:'Brush your teeth',points:100,color:'#f5c8f9'}];
const goals=[{icon:'🎮',name:'Game time',points:600,color:'#b0e0ff'},{icon:'🍦',name:'Ice cream',points:900,color:'#ffdfb6'},{icon:'🧸',name:'Special toy',points:1400,color:'#f0b0ff'}];
export default function App(){
 const [page,setPage]=useState<Page>('Home');
 const [emoji,setEmoji]=useState('🌱');
 const [childName,setChildName]=useState<string>(()=>localStorage.getItem('pip.preview.childName')||'');
 const [editing,setEditing]=useState(false);
 const [done,setDone]=useState<number[]>([]);
 const [selected,setSelected]=useState<number|null>(null);
 const today=chores.filter(c=>done.includes(c.id)).reduce((sum,c)=>sum+c.points,0);
 const total= today;
 const task=chores.find(c=>c.id===selected);
 const now=new Date();
 const greeting=now.getHours()<12?'Good morning':now.getHours()<18?'Good afternoon':'Good evening';
 function taskGrid(){return <div className="task-grid">{chores.map(c=><button key={c.id} className="task-card" style={{background:c.color}} onClick={()=>setSelected(c.id)}><span className="task-icon">{c.icon}</span><strong>{c.name}</strong><span className="point-pill">{done.includes(c.id)?'✓ Done':'+'+c.points+' pts'}</span></button>)}</div>}
 return <main className="pip-shell"><header className="pip-header"><div><h1>Pip<span>.</span></h1></div><button className="avatar" aria-label="Choose profile emoji" onClick={()=>setEditing(!editing)}>{emoji}</button></header>
 {editing&&<section className="panel"><h2>Preview profile</h2><label>Display name <input value={childName} onChange={e=>{setChildName(e.target.value);localStorage.setItem('pip.preview.childName',e.target.value)}} placeholder="Enter name" /></label><h2>Choose an emoji</h2><div className="emoji-grid">{emojis.map(e=><button key={e} aria-label={'Choose '+e} onClick={()=>{setEmoji(e);setEditing(false)}}>{e}</button>)}</div></section>}
 {page==='Home'&&<><section className="hero"><div className="greeting"><span className="hero-avatar">{emoji}</span><div><small>My Pip</small><h2>{greeting}{childName?`, ${childName}`:''}!</h2><p>{now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</p></div></div><div className="balance-grid"><div><span>✨</span><small>Today</small><strong>{today}</strong></div><div><span>👛</span><small>Total</small><strong>{total}</strong></div></div></section><section className="progress-card"><div><strong>Today's progress</strong><span>{done.length} of {chores.length} chores</span></div><progress max={chores.length} value={done.length}/></section><section className="task-section"><div className="section-heading"><h2>Available tasks</h2><button onClick={()=>setPage('Chores')}>View all →</button></div>{taskGrid()}</section><section className="panel reward-preview"><span>🎁</span><div><h2>My rewards</h2><p>Save your points for something special.</p></div><button onClick={()=>setPage('Goals')}>Explore →</button></section></>}
 {page==='Chores'&&<section className="task-section"><h2>My chores</h2>{taskGrid()}</section>}
 {page==='Goals'&&<section className="task-section"><h2>My goals</h2><p className="goal-intro">You have {total} sample points.</p><div className="task-grid">{goals.map(g=><article key={g.name} className="task-card" style={{background:g.color}}><span className="task-icon">{g.icon}</span><strong>{g.name}</strong><span className="point-pill">{g.points} pts · {total>=g.points?'Ready':'🔒'}</span><progress max={g.points} value={Math.min(total,g.points)}/></article>)}</div></section>}
 {page==='Games'&&<section className="panel"><h2>🎮 Games</h2><p>Coming later!</p></section>}
 {task&&<div className="modal-shade" onClick={()=>setSelected(null)}><section className="task-modal" role="dialog" aria-modal="true" aria-label={task.name} onClick={e=>e.stopPropagation()}><button className="close-modal" aria-label="Close" onClick={()=>setSelected(null)}>×</button><div className="modal-icon" style={{background:task.color}}>{task.icon}</div><h2>{task.name}</h2><span className="point-pill">+{task.points} pts</span><p>{done.includes(task.id)?'You already finished this chore!':'Finish your chore to earn sample points.'}</p><button className="complete-btn" disabled={done.includes(task.id)} onClick={()=>{setDone(old=>old.includes(task.id)?old:[...old,task.id]);setSelected(null)}}>{done.includes(task.id)?'✓ Completed':'✓ Complete task'}</button></section></div>}
 <nav aria-label="Main navigation">{tabs.map(([name,icon])=><button key={name} aria-current={page===name?'page':undefined} onClick={()=>{setPage(name);setSelected(null)}}><span>{icon}</span>{name}</button>)}</nav></main>
}