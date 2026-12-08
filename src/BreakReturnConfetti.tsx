import { useEffect, useMemo, useRef, type CSSProperties } from 'react';

// Matches the supplied launchConfetti implementation. Generate a fresh,
// randomized set of pieces each time the existing React component mounts.
const COUNT = 80;
const FALL_MS = 5000;
const colors = ['#f7b6c8', '#b8d8f8', '#c9b8f2', '#fbe3a1', '#b8ecd0', '#fcc9a8', '#f4a6d0'];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

type Piece = {
  x: number;
  duration: number;
  delay: number;
  drift: number;
  width: number;
  height: number;
  color: string;
  dot: boolean;
  sway: number;
  tilt: number;
  swayDuration: number;
  swayPhase: number;
};

function makeConfetti(): { pieces: Piece[]; lifetime: number; removeAfter: number } {
  let longest = 0;
  const pieces = Array.from({ length: COUNT }, (_, i) => {
    const duration = rnd(FALL_MS * 0.8, FALL_MS * 1.2);
    const delay = rnd(0, FALL_MS * 0.6);
    longest = Math.max(longest, duration + delay);
    const width = rnd(14, 26);
    const dot = i % 6 === 0;
    return {
      x: ((i + Math.random()) / COUNT) * 96 + 1,
      duration,
      delay,
      drift: rnd(-90, 90),
      width,
      height: dot ? width : rnd(24, 44),
      color: colors[Math.floor(Math.random() * colors.length)],
      dot,
      sway: rnd(16, 44),
      tilt: rnd(-150, 150),
      swayDuration: rnd(1.6, 3.2),
      swayPhase: -rnd(0, 3),
    };
  });
  return { pieces, lifetime: longest + 400, removeAfter: longest + 500 };
}

export default function BreakReturnConfetti({ onFinished }: { onFinished: () => void }) {
  const { pieces, lifetime, removeAfter } = useMemo(makeConfetti, []);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  // As with the supplied JavaScript, clean up even if an animationend event
  // is interrupted by tab visibility or a motion-preference change.
  useEffect(() => {
    const timer = window.setTimeout(() => onFinishedRef.current(), removeAfter);
    return () => window.clearTimeout(timer);
  }, [removeAfter]);

  return (
    <div
      className="break-return-confetti"
      aria-hidden="true"
      style={{ '--return-lifetime': lifetime + 'ms' } as CSSProperties}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onFinishedRef.current();
      }}
    >
      {pieces.map((piece, i) => (
        <span
          key={i}
          className="break-return-faller"
          style={
            {
              left: piece.x + '%',
              '--return-duration': piece.duration + 'ms',
              '--return-delay': piece.delay + 'ms',
              '--return-drift': piece.drift + 'px',
            } as CSSProperties
          }
        >
          <span
            className="break-return-piece"
            style={
              {
                width: piece.width + 'px',
                height: piece.height + 'px',
                backgroundColor: piece.color,
                borderRadius: piece.dot ? '50%' : undefined,
                '--return-sway': piece.sway + 'px',
                '--return-tilt': piece.tilt + 'deg',
                '--return-sway-duration': piece.swayDuration + 's',
                '--return-sway-phase': piece.swayPhase + 's',
              } as CSSProperties
            }
          />
        </span>
      ))}
    </div>
  );
}
