import { useState, useEffect } from 'react';

type Page = 'Home' | 'Chores' | 'Goals' | 'Games' | 'Profile';
type Item = {
  id: number;
  icon: string;
  name: string;
  points: number;
  color: string;
};

const tabs: [Page, string][] = [
  ['Home', '🏠'],
  ['Chores', '🧹'],
  ['Goals', '🎁'],
  ['Games', '🎮'],
  ['Profile', '🌱']
];

const emojis = ['🌱','🐱','🦊','🐸','🦄','🐙','🐼','🦋','🌈','🐉','⭐','🍓','🐝'];

const themes = {
  lavender: { name: 'Lavender', primary: '#6266f1', secondary: '#885df5', bg: '#f5f4fa' },
  bubblegum: { name: 'Bubblegum', primary: '#db2777', secondary: '#ec4899', bg: '#fff0f6' },
  ocean: { name: 'Ocean', primary: '#0369a1', secondary: '#0891b2', bg: '#edf8ff' },
  mint: { name: 'Mint', primary: '#047857', secondary: '#0d9488', bg: '#edfdf4' },
  sunshine: { name: 'Sunshine', primary: '#b45309', secondary: '#d97706', bg: '#fff8e7' },
  midnight: { name: 'Midnight', primary: '#1e293b', secondary: '#475569', bg: '#e2e8f0' },
  peach: { name: 'Peach', primary: '#c2410c', secondary: '#fb923c', bg: '#fff1e6' },
  rose: { name: 'Rose', primary: '#be123c', secondary: '#fb7185', bg: '#fff1f2' }
};

const initialChores: Item[] = [
  {id:1,icon:'🛏️',name:'Make your bed',points:100,color:'#a9def5'},
  {id:2,icon:'📚',name:'Read a book',points:100,color:'#ffdfb6'},
  {id:3,icon:'🧺',name:'Tidy your room',points:300,color:'#b6ffcc'},
  {id:4,icon:'🪥',name:'Brush your teeth',points:100,color:'#f5c8f9'}
];

const initialGoals: Item[] = [
  {id:1,icon:'🎮',name:'Game time',points:600,color:'#b0e0ff'},
  {id:2,icon:'🍦',name:'Ice cream',points:900,color:'#ffdfb6'},
  {id:3,icon:'🧸',name:'Special toy',points:1400,color:'#f0b0ff'}
];

function useSavedState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? fallback : JSON.parse(saved);
    } catch {
      return fallback;
    }
  });

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);

  return [value, setValue] as const;
}

export default function App() {
  const [page, setPage] = useState<Page>('Home');
  const [emoji, setEmoji] = useSavedState('pip.emoji', '🌱');
  const [childName, setChildName] = useSavedState(
    'pip.childName',
    localStorage.getItem('pip.preview.childName') || ''
  );

  const [theme, setTheme] = useSavedState<keyof typeof themes>('pip.dashboardTheme', 'lavender');
  const [chores, setChores] = useSavedState('pip.chores.v2', initialChores);
  const [goals, setGoals] = useSavedState('pip.goals.v2', initialGoals);
  const [completed, setCompleted] = useSavedState<
    {id: number; points: number; date: string}[]
  >('pip.completed', []);

  const [isParent, setIsParent] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [adding, setAdding] = useState<'chore' | 'goal' | null>(null);
  const [newName, setNewName] = useState('');
  const [newPoints, setNewPoints] = useState(100);
  const [newEmoji, setNewEmoji] = useState('⭐');
  const [newColor, setNewColor] = useState('#b6ffcc');

  const colors = themes[theme] || themes.lavender;
  const now = new Date();
  const date = now.toDateString();
  const done = completed.filter(c => c.date === date).map(c => c.id);
  const today = completed.filter(c => c.date === date).reduce((sum,c) => sum+c.points,0);
  const total = completed.reduce((sum,c) => sum+c.points,0);
  const finishedCount = chores.filter(c => done.includes(c.id)).length;
  const task = chores.find(c => c.id === selected);

  const greeting = now.getHours() < 12
    ? 'Good morning'
    : now.getHours() < 18
    ? 'Good afternoon'
    : 'Good evening';

  function openAdd(type: 'chore' | 'goal') {
    if (!isParent) return;
    setNewName('');
    setNewPoints(type === 'chore' ? 100 : 500);
    setNewEmoji(type === 'chore' ? '⭐' : '🎁');
    setNewColor('#b6ffcc');
    setAdding(type);
  }

  function saveItem() {
    if (!isParent || !adding || !newName.trim() ||
        !Number.isInteger(newPoints) || newPoints <= 0) return;

    const item: Item = {
      id: Date.now(),
      name: newName.trim(),
      points: newPoints,
      icon: newEmoji || '⭐',
      color: newColor
    };

    if (adding === 'chore') {
      setChores(old => [...old, item]);
    } else {
      setGoals(old => [...old, item]);
    }

    setAdding(null);
  }

  function deleteItem(type: 'chore' | 'goal', id: number) {
    if (!isParent || !confirm(`Delete this ${type}?`)) return;

    if (type === 'chore') {
      setChores(old => old.filter(c => c.id !== id));
    } else {
      setGoals(old => old.filter(g => g.id !== id));
    }
  }

  function completeTask(item: Item) {
    setCompleted(old => {
      if (old.some(c => c.id === item.id && c.date === date)) return old;
      return [...old, {id:item.id, points:item.points, date}];
    });
    setSelected(null);
  }

  function taskGrid() {
    return (
      <div className="task-grid">
        {chores.map(c => (
          <div className="editable-card" key={c.id}>
            <button
              className="task-card"
              style={{background:c.color}}
              onClick={() => setSelected(c.id)}
            >
              <span className="task-icon">{c.icon}</span>
              <strong>{c.name}</strong>
              <span className="point-pill">
                {done.includes(c.id) ? '✓ Done' : '+'+c.points+' pts'}
              </span>
            </button>

            {isParent && (
              <button
                className="delete-item"
                aria-label={`Delete ${c.name}`}
                onClick={() => deleteItem('chore', c.id)}
              >🗑️</button>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <main className="pip-shell" style={{background:colors.bg}}>
      <style>{`
        .pip-shell {
          min-height: 100vh;
          padding-bottom: 110px;
        }
        body:has(.pip-shell) {
          background: ${colors.bg};
        }
        .pip-shell .hero {
          background: linear-gradient(125deg, ${colors.primary}, ${colors.secondary});
        }
        .pip-shell .pip-header h1,
        .pip-shell nav button[aria-current="page"] {
          color: ${colors.primary};
        }
        .pip-shell .pip-header h1 span {
          color: ${colors.secondary};
        }
        .pip-shell nav button[aria-current="page"] {
          background: ${colors.bg};
        }
        .pip-shell .complete-btn,
        .pip-shell .add-item {
          background: ${colors.primary};
          color: white;
        }
        .pip-shell progress {
          accent-color: ${colors.primary};
        }
        .pip-shell progress::-webkit-progress-value {
          background: ${colors.primary};
        }
        .pip-shell progress::-moz-progress-bar {
          background: ${colors.primary};
        }
        .theme-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 12px;
          margin: 16px 0;
        }
        .theme-option {
          border: 3px solid transparent;
          border-radius: 16px;
          padding: 14px;
          cursor: pointer;
          font-weight: 700;
        }
        .theme-option.active {
          border-color: ${colors.primary};
        }
        .theme-swatch {
          display: block;
          height: 34px;
          border-radius: 10px;
          margin-bottom: 8px;
        }
        .editable-card {
          position: relative;
          min-width: 0;
        }
        .editable-card .task-card {
          width: 100%;
          height: 100%;
          box-sizing: border-box;
        }
        .delete-item {
          position: absolute;
          top: 8px;
          right: 8px;
          border: none;
          border-radius: 10px;
          background: white;
          padding: 7px;
          cursor: pointer;
          z-index: 1;
        }
        .add-item {
          border: none;
          border-radius: 12px;
          padding: 12px 18px;
          font-weight: 700;
          cursor: pointer;
          margin: 12px 0;
        }
        .item-form {
          display: flex;
          flex-direction: column;
          gap: 12px;
          text-align: left;
        }
        .item-form label {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .item-form input {
          width: 100%;
          box-sizing: border-box;
          padding: 12px;
          border: 1px solid #d1d5db;
          border-radius: 10px;
        }
        .parent-indicator {
          background: ${colors.primary};
          color: white;
          border-radius: 20px;
          padding: 6px 12px;
          font-size: 12px;
        }
        .profile-section h2 {
          margin-top: 20px;
        }
      `}</style>

      <header className="pip-header">
        <div><h1>Pip<span>.</span></h1></div>
        {isParent && <span className="parent-indicator">Parent preview</span>}
      </header>

      {page === 'Home' && (
        <>
          <section className="hero">
            <div className="greeting">
              <span className="hero-avatar">{emoji}</span>
              <div>
                <small>My Pip</small>
                <h2>{greeting}{childName ? `, ${childName}` : ''}!</h2>
                <p>{now.toLocaleDateString(undefined,{
                  weekday:'long',month:'long',day:'numeric'
                })}</p>
              </div>
            </div>

            <div className="balance-grid">
              <div>
                <span>✨</span>
                <small>Today</small>
                <strong>{today}</strong>
              </div>
              <div>
                <span>👛</span>
                <small>Total</small>
                <strong>{total}</strong>
              </div>
            </div>
          </section>

          <section className="progress-card">
            <div>
              <strong>Today's progress</strong>
              <span>{finishedCount} of {chores.length} chores</span>
            </div>
            <progress max={Math.max(1,chores.length)} value={finishedCount}/>
          </section>

          <section className="task-section">
            <div className="section-heading">
              <h2>Available tasks</h2>
              <button onClick={() => setPage('Chores')}>View all →</button>
            </div>
            {taskGrid()}
          </section>

          <section className="panel reward-preview">
            <span>🎁</span>
            <div>
              <h2>My rewards</h2>
              <p>Save your points for something special.</p>
            </div>
            <button onClick={() => setPage('Goals')}>Explore →</button>
          </section>
        </>
      )}

      {page === 'Chores' && (
        <section className="task-section">
          <h2>My chores</h2>
          {isParent && (
            <button className="add-item" onClick={() => openAdd('chore')}>
              ＋ Add chore
            </button>
          )}
          {chores.length === 0 && <p>No chores yet!</p>}
          {taskGrid()}
        </section>
      )}

      {page === 'Goals' && (
        <section className="task-section">
          <h2>My goals</h2>
          <p className="goal-intro">You have {total} points.</p>

          {isParent && (
            <button className="add-item" onClick={() => openAdd('goal')}>
              ＋ Add goal
            </button>
          )}

          {goals.length === 0 && <p>No goals yet!</p>}

          <div className="task-grid">
            {goals.map(g => (
              <div className="editable-card" key={g.id}>
                <article className="task-card" style={{background:g.color}}>
                  <span className="task-icon">{g.icon}</span>
                  <strong>{g.name}</strong>
                  <span className="point-pill">
                    {g.points} pts · {total >= g.points ? 'Ready' : '🔒'}
                  </span>
                  <progress max={g.points} value={Math.min(total,g.points)}/>
                </article>

                {isParent && (
                  <button
                    className="delete-item"
                    aria-label={`Delete ${g.name}`}
                    onClick={() => deleteItem('goal',g.id)}
                  >🗑️</button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {page === 'Games' && (
        <section className="panel">
          <h2>🎮 Games</h2>
          <p>Coming later!</p>
        </section>
      )}

      {page === 'Profile' && (
        <section className="panel profile-section">
          <h2>{emoji} My profile</h2>

          <label>
            Display name
            <input
              value={childName}
              onChange={e => setChildName(e.target.value)}
              placeholder="Enter name"
            />
          </label>

          <h2>Choose an emoji</h2>
          <div className="emoji-grid">
            {emojis.map(e => (
              <button
                key={e}
                aria-label={'Choose '+e}
                aria-pressed={emoji === e}
                onClick={() => setEmoji(e)}
              >{e}</button>
            ))}
          </div>

          <h2>Dashboard theme</h2>
          <div className="theme-grid">
            {(Object.keys(themes) as (keyof typeof themes)[]).map(key => (
              <button
                key={key}
                className={`theme-option ${theme === key ? 'active' : ''}`}
                style={{background:themes[key].bg}}
                onClick={() => setTheme(key)}
              >
                <span
                  className="theme-swatch"
                  style={{
                    background:`linear-gradient(125deg,${themes[key].primary},${themes[key].secondary})`
                  }}
                />
                {themes[key].name} {theme === key ? '✓' : ''}
              </button>
            ))}
          </div>

          <h2>Account preview</h2>
          <button
            className="add-item"
            onClick={() => setIsParent(!isParent)}
          >
            {isParent ? 'Switch to child preview' : 'Switch to parent preview'}
          </button>
        </section>
      )}

      {task && (
        <div className="modal-shade" onClick={() => setSelected(null)}>
          <section
            className="task-modal"
            role="dialog"
            aria-modal="true"
            aria-label={task.name}
            onClick={e => e.stopPropagation()}
          >
            <button className="close-modal" aria-label="Close"
              onClick={() => setSelected(null)}>×</button>

            <div className="modal-icon" style={{background:task.color}}>
              {task.icon}
            </div>
            <h2>{task.name}</h2>
            <span className="point-pill">+{task.points} pts</span>
            <p>
              {done.includes(task.id)
                ? 'You already finished this chore!'
                : 'Finish your chore to earn points.'}
            </p>
            <button
              className="complete-btn"
              disabled={done.includes(task.id)}
              onClick={() => completeTask(task)}
            >
              {done.includes(task.id) ? '✓ Completed' : '✓ Complete task'}
            </button>
          </section>
        </div>
      )}

      {adding && isParent && (
        <div className="modal-shade" onClick={() => setAdding(null)}>
          <section
            className="task-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Add ${adding}`}
            onClick={e => e.stopPropagation()}
          >
            <button className="close-modal" aria-label="Close"
              onClick={() => setAdding(null)}>×</button>

            <h2>Add {adding}</h2>

            <form className="item-form" onSubmit={e => {
              e.preventDefault();
              saveItem();
            }}>
              <label>
                Name
                <input value={newName} required
                  onChange={e => setNewName(e.target.value)}/>
              </label>

              <label>
                Points
                <input type="number" min="1" step="1" required
                  value={newPoints}
                  onChange={e => setNewPoints(Number(e.target.value))}/>
              </label>

              <label>
                Emoji
                <input value={newEmoji}
                  onChange={e => setNewEmoji(e.target.value)}/>
              </label>

              <label>
                Card color
                <input type="color" value={newColor}
                  onChange={e => setNewColor(e.target.value)}/>
              </label>

              <button className="complete-btn" type="submit">
                Save {adding}
              </button>
            </form>
          </section>
        </div>
      )}

      <nav aria-label="Main navigation">
        {tabs.map(([name,icon]) => (
          <button
            key={name}
            aria-current={page === name ? 'page' : undefined}
            onClick={() => {
              setPage(name);
              setSelected(null);
              setAdding(null);
            }}
          >
            <span>{name === 'Profile' ? emoji : icon}</span>
            {name}
          </button>
        ))}
      </nav>
    </main>
  );
}