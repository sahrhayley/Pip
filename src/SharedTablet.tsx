import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PipIcon } from './pip-icons';
import type { TabletKid } from './shared-tablet';
import './SharedTablet.css';

const ASK_AFTER = 30_000;
const SIGN_OUT_AFTER = ASK_AFTER + 15_000;

/** Sign-in screen for the shared tablet: tap a face, then the pictures. */
export function WhosPlaying({
  kids,
  themes,
  header,
  speaker,
  picker,
  loadBalances,
  onSignIn,
  onGrownUp,
}: {
  kids: TabletKid[];
  themes: Record<string, { primary: string; bg: string }>;
  header: ReactNode;
  speaker: (text: string) => ReactNode;
  picker: (value: string[], onChange: (next: string[]) => void, length: 3 | 6) => ReactNode;
  /** What each kid has saved, by login code. */
  loadBalances: (logins: string[]) => Promise<Record<string, ReactNode>>;
  onSignIn: (login: string, pictures: string[]) => Promise<void>;
  onGrownUp: () => void;
}) {
  const [kid, setKid] = useState<TabletKid | null>(null);
  const [sequence, setSequence] = useState<string[]>([]);
  const [length, setLength] = useState<3 | 6>(3);
  const [problem, setProblem] = useState<'' | 'wrong' | 'grown-up'>('');
  const busy = useRef(false);
  const [balances, setBalances] = useState<Record<string, ReactNode>>({});

  // Refresh while the screen waits, so stars approved on a parent's phone show up.
  useEffect(() => {
    if (!kids.length) return;
    let stopped = false;
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      void loadBalances(kids.map((item) => item.login))
        .then((next) => !stopped && setBalances(next))
        // A missing number is better than an old one.
        .catch(() => !stopped && setBalances({}));
    };
    load();
    const timer = window.setInterval(load, 60_000);
    document.addEventListener('visibilitychange', load);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, []);

  function choose(next: TabletKid | null) {
    setKid(next);
    setSequence([]);
    setLength(3);
    setProblem('');
  }
  // The last picture signs in, so there is no button to read.
  async function change(next: string[]) {
    if (!kid || busy.current) return;
    setSequence(next);
    setProblem('');
    if (next.length < length) return;
    busy.current = true;
    try {
      await onSignIn(kid.login, next);
    } catch (e) {
      setSequence([]);
      // 401 is a wrong picture. Anything else (lockout, server off) needs an adult.
      setProblem((e as { status?: number }).status === 401 ? 'wrong' : 'grown-up');
    } finally {
      busy.current = false;
    }
  }

  const theme = themes[kid?.theme || 'lavender'] || themes.lavender;
  return (
    <main
      className="pip-shell login-shell tablet-home"
      style={{ '--pip-primary': theme.primary, '--pip-bg': theme.bg } as CSSProperties}
    >
      <header className="pip-header">{header}</header>
      <section className="panel tablet-panel">
        {!kid ? (
          <>
            <h2>Who’s playing?</h2>
            {speaker('Who’s playing? Tap your face.')}
            <div className="tablet-faces">
              {kids.map((item) => (
                <button
                  type="button"
                  key={item.login}
                  style={{ '--face': (themes[item.theme] || themes.lavender).primary } as CSSProperties}
                  onClick={() => choose(item)}
                >
                  <span className="tablet-face" aria-hidden="true">
                    <PipIcon value={item.emoji} />
                  </span>
                  {item.name}
                  {balances[item.login] != null && (
                    <span className="tablet-balance">{balances[item.login]}</span>
                  )}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <button type="button" className="tablet-back" aria-label="Back" onClick={() => choose(null)}>
              ←
            </button>
            <span className="tablet-face" aria-hidden="true">
              <PipIcon value={kid.emoji} />
            </span>
            <h2>{kid.name}</h2>
            {picker(sequence, (next) => void change(next), length)}
            {problem && (
              <p role="alert" className="tablet-problem">
                <span aria-hidden="true">{problem === 'wrong' ? '🔁' : '🧑‍🦱'}</span>
                {problem === 'wrong' ? 'Try again' : 'Get a grown-up'}
              </p>
            )}
            <button
              type="button"
              className="text-action"
              onClick={() => {
                setLength(length === 3 ? 6 : 3);
                setSequence([]);
              }}
            >
              {length === 3 ? 'My old password has six pictures' : 'Use three pictures instead'}
            </button>
          </>
        )}
      </section>
      <button type="button" className="tablet-grownup" onClick={onGrownUp}>
        Grown-ups
      </button>
    </main>
  );
}

/** Asks "Still there?" after 30 quiet seconds, then signs out 15 seconds later. */
export function IdleSignOut({
  paused,
  emoji,
  onAsk,
  onSignOut,
}: {
  paused: boolean;
  emoji: string;
  onAsk: () => void;
  onSignOut: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const asked = useRef(false);
  const last = useRef(Date.now());
  const latest = useRef({ paused, onAsk, onSignOut });
  latest.current = { paused, onAsk, onSignOut };

  function ask(on: boolean) {
    if (asked.current === on) return;
    asked.current = on;
    setAsking(on);
    if (on) latest.current.onAsk();
  }
  function stay() {
    last.current = Date.now();
    ask(false);
  }

  useEffect(() => {
    let leaving = false;
    // Clock times, not countdowns, so a tablet that slept still knows how long it was.
    function check() {
      if (latest.current.paused) return stay();
      const quiet = Date.now() - last.current;
      if (quiet >= SIGN_OUT_AFTER) {
        if (leaving) return;
        leaving = true;
        void latest.current.onSignOut().finally(() => (leaving = false));
      } else ask(quiet >= ASK_AFTER);
    }
    function touched(event: Event) {
      // A first tap after a long sleep must not revive the last kid's session.
      if (!latest.current.paused && Date.now() - last.current >= SIGN_OUT_AFTER) return check();
      if (!asked.current) last.current = Date.now();
      // While asking, only a tap (handled by the screen itself) or a key counts.
      else if (event.type === 'keydown') stay();
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'wheel'];
    events.forEach((name) => window.addEventListener(name, touched, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', check);
    const timer = window.setInterval(check, 1000);
    return () => {
      window.clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, touched, { capture: true }));
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  if (!asking) return null;
  return createPortal(
    // Stays up until the click lands, so the tap can't press something underneath.
    <div
      className="tablet-idle"
      role="alertdialog"
      aria-label="Still there?"
      onClick={stay}
    >
      <button type="button">
        <span className="tablet-ring">
          <span className="tablet-face" aria-hidden="true">
            <PipIcon value={emoji} />
          </span>
        </span>
        Still there?
      </button>
    </div>,
    document.body,
  );
}
