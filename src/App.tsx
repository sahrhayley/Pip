import {useState} from 'react';
import {supabase} from './supabase';
type Page='Home'|'Chores'|'Goals'|'Games';
const tabs:[Page,string][]=[['Home','🏠'],['Chores','🧹'],['Goals','🎁'],['Games','🎮']];
const emojis=['🐱','🦊','🐸','🦄','🐙','🐼','🦋','🌈','🐉','⭐','🍓','🐝'];
export default function App(){
 const [page,setPage]=useState<Page>('Home');
 const [emoji,setEmoji]=useState('🌱');
 const [editing,setEditing]=useState(false);
 return <main className="shell"><header><div><h1>Pip<span>.</span></h1><p>Little steps. Big rewards.</p></div><button className="avatar" aria-label="Preview profile emoji" onClick={()=>setEditing(!editing)}>{emoji}</button></header>
 <aside className="notice">Design preview · {supabase?'Database configuration detected':'Database not connected'} · No real accounts or rewards yet.</aside>
 {editing&&<section className="panel"><h2>Choose an emoji</h2><div className="emoji-grid">{emojis.map(e=><button key={e} aria-label={'Choose '+e} onClick={()=>{setEmoji(e);setEditing(false)}}>{e}</button>)}</div></section>}
 {page==='Home'&&<><section className="hero"><h2>Ready for today?</h2><p>Every little step counts.</p></section><section className="panel"><h2>My rewards</h2><p>Your balance will appear here after setup.</p></section><section className="panel"><h2>Today's chores</h2><p>No chores assigned in this preview.</p></section></>}
 {page==='Chores'&&<section className="panel"><h2>My chores</h2><p>Picture-based chores will appear here.</p></section>}
 {page==='Goals'&&<section className="panel"><h2>My goals</h2><p>Save your rewards for something special.</p></section>}
 {page==='Games'&&<section className="panel"><h2>Games</h2><p>Coming later!</p></section>}
 <nav aria-label="Main navigation">{tabs.map(([name,icon])=><button key={name} aria-current={page===name?'page':undefined} onClick={()=>setPage(name)}><span>{icon}</span>{name}</button>)}</nav></main>
}