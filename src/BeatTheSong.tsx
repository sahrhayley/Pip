import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { PipIcon, pipIconUrl } from './pip-icons';
import { stopSpeaking } from './pip-voice';
import './BeatTheSong.css';

// Original songs made for Pip. The song is the timer: when it ends, time is up.
const songs = [
  {
    id: 'short',
    label: 'Short',
    time: '1 minute',
    seconds: 60,
    color: '#a9eac3',
    url: new URL('./assets/songs/song-short.mp3', import.meta.url).href,
  },
  {
    id: 'medium',
    label: 'Medium',
    time: '2 minutes',
    seconds: 120,
    color: '#b5defd',
    url: new URL('./assets/songs/song-medium.mp3', import.meta.url).href,
  },
  {
    id: 'long',
    label: 'Long',
    time: '5 minutes',
    seconds: 300,
    color: '#dccbfb',
    url: new URL('./assets/songs/song-long.mp3', import.meta.url).href,
  },
];
type Song = (typeof songs)[number];

// The rainbow ring: dots disappear from the blue end, so only red is left at the finish.
const DOTS = 20;
const dotColors = ['#ef1c1c', '#ff7a12', '#ffdc00', '#1253e6'];
const dots = Array.from({ length: DOTS }, (_, i) => {
  const angle = 9 + (360 / DOTS) * i,
    radians = (angle * Math.PI) / 180;
  return {
    left: 50 + 39.8 * Math.sin(radians) - 5.85 + '%',
    top: 50 - 39.8 * Math.cos(radians) - 5.85 + '%',
    transform: `rotate(${angle}deg)`,
    background: dotColors[Math.floor((i * dotColors.length) / DOTS)],
  };
});

/** Shows one of Hayley's icons once a file with that name is added; nothing until then. */
function SongIcon({ name }: { name: string }) {
  const url = pipIconUrl(name);
  return url ? <img className="beat-icon" src={url} alt="" draggable={false} /> : null;
}

type BeatChore = { id: string; name: string; icon: string | null };

/** The button on the back of a chore card. */
export function BeatSongButton({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="chore-song-button" disabled={disabled} onClick={onClick}>
      <SongIcon name="beat-song" />
      Beat the song
    </button>
  );
}

/** Full screen song timer for one chore: pick a song, then race the rainbow ring. */
export default function BeatTheSong<T extends BeatChore>({
  chore,
  busy,
  colors,
  speaker,
  onDone,
  onClose,
  onPlayingChange,
}: {
  chore: T;
  busy: boolean;
  colors: { primary: string; bg: string };
  speaker: (text: string, label: string) => ReactNode;
  onDone: (chore: T) => Promise<void>;
  onClose: () => void;
  onPlayingChange: (playing: boolean) => void;
}) {
  const [song, setSong] = useState<Song | null>(null);
  const [left, setLeft] = useState(DOTS);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);

  function close() {
    audio.current?.pause();
    stopSpeaking();
    onClose();
  }
  function play() {
    // A blocked or failed start leaves the Play button showing, so a tap can retry.
    void audio.current?.play().catch(() => setPlaying(false));
  }
  // Called straight from a tap: iPhone and iPad only start audio that way.
  function start(next: Song) {
    const player = audio.current;
    if (!player) return;
    stopSpeaking();
    setSong(next);
    setLeft(DOTS);
    setEnded(false);
    player.src = next.url;
    play();
  }
  function replay() {
    if (!audio.current) return;
    audio.current.currentTime = 0;
    setLeft(DOTS);
    setEnded(false);
    play();
  }
  async function finish() {
    audio.current?.pause();
    await onDone(chore);
    close();
  }

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);

  // The shared tablet must not sign a kid out mid-song.
  useEffect(() => {
    onPlayingChange(playing);
    return () => onPlayingChange(false);
  }, [playing]);

  // Keep the screen awake during a song, where the browser allows it (HTTPS only).
  useEffect(() => {
    if (!playing) return;
    let lock: WakeLockSentinel | undefined,
      stopped = false;
    const request = () => {
      if (document.visibilityState !== 'visible') return;
      void navigator.wakeLock
        ?.request('screen')
        .then((next) => {
          if (stopped) void next.release();
          else lock = next;
        })
        .catch(() => {});
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, [playing]);

  const art = <PipIcon value={chore.icon || '⭐'} />;
  const heading = ended ? 'Keep going!' : left <= 4 ? 'Almost there!' : chore.name;

  return createPortal(
    <div
      className="beat-screen"
      role="dialog"
      aria-modal="true"
      aria-label="Beat the song"
      style={{ '--pip-primary': colors.primary, '--pip-bg': colors.bg } as CSSProperties}
    >
      <audio
        ref={audio}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => {
          if (!song) return;
          const share = 1 - event.currentTarget.currentTime / song.seconds;
          setLeft(Math.max(0, Math.min(DOTS, Math.ceil(share * DOTS))));
        }}
        onEnded={() => {
          setLeft(0);
          setEnded(true);
        }}
      />
      <div className="beat-content">
        <button type="button" className="beat-close" aria-label="Close" onClick={close}>
          ×
        </button>
        {!song ? (
          <>
            <div className="beat-picture">{art}</div>
            <h2>Pick a song</h2>
            {speaker('Pick a song. Short, medium, or long.', 'Read song choices aloud')}
            {songs.map((item) => (
              <button
                type="button"
                className="beat-song"
                key={item.id}
                style={{ '--beat-color': item.color } as CSSProperties}
                onClick={() => start(item)}
              >
                <SongIcon name={'song-' + item.id} />
                <span>
                  {item.label}
                  <small>{item.time}</small>
                </span>
              </button>
            ))}
          </>
        ) : (
          <>
            <div className="beat-ring" role="img" aria-label={`${left} of ${DOTS} left`}>
              {dots.map((style, i) => (
                <i key={i} className={i < left ? undefined : 'is-gone'} style={style} />
              ))}
              <span className="beat-ring-art">{art}</span>
            </div>
            <h2 aria-live="polite">{heading}</h2>
            {!ended && (
              <button
                type="button"
                className="beat-pause"
                aria-label={playing ? 'Pause' : 'Play'}
                onClick={() => (playing ? audio.current?.pause() : play())}
              >
                {pipIconUrl(playing ? 'song-pause' : 'song-play') ? (
                  <SongIcon name={playing ? 'song-pause' : 'song-play'} />
                ) : playing ? (
                  'Pause'
                ) : (
                  'Play'
                )}
              </button>
            )}
            <button type="button" className="beat-done" disabled={busy} onClick={finish}>
              I did it!
            </button>
            {ended && (
              <button type="button" className="beat-again" onClick={replay}>
                Play again
              </button>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
