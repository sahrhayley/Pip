import { Children, useState, type ButtonHTMLAttributes, type CSSProperties } from 'react';

// Adapted from Uiverse.io by marcelodolza (user-provided HTML and CSS).
// Native button semantics, stable labels, and theme-responsive sizing for Pip.
export default function AnimatedButton({
  children,
  className = '',
  onClick,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const [press, setPress] = useState(0);
  const parts = Children.toArray(children);
  const plain = parts.every((part) => typeof part === 'string' || typeof part === 'number');
  const label = plain ? parts.join('') : '';
  let character = 0;
  return (
    <button
      {...props}
      className={className + ' pip-action-button'}
      onClick={(event) => {
        setPress((n) => n + 1);
        onClick?.(event);
      }}
    >
      <span className="pip-action-bg" aria-hidden="true" />

      <span className="pip-action-wrap">
        <span className="pip-action-outline" aria-hidden="true" />
        <span className="pip-action-content">
          {plain ? (
            <>
              <span className="pip-action-accessible">{label}</span>
              <span
                key={'text-' + press + '-' + label}
                className={'pip-action-label' + (press ? ' pip-action-fired' : '')}
                aria-hidden="true"
              >
                {label
                  .trim()
                  .split(/\s+/)
                  .map((word, i) => (
                    <span className="pip-action-word" key={i}>
                      {Array.from(word).map((ch, j) => (
                        <span
                          className="pip-action-char"
                          key={j}
                          style={{ '--i': Math.min(++character, 16) } as CSSProperties}
                        >
                          {ch}
                        </span>
                      ))}
                    </span>
                  ))}
              </span>
            </>
          ) : (
            children
          )}
          <span className="pip-action-arrow" aria-hidden="true">
            <span />
          </span>
        </span>
      </span>
    </button>
  );
}
