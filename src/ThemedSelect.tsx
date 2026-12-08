import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

type Option = { value: string; label: string; disabled?: boolean };
type Props = {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
};

export default function ThemedSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
  placeholder = 'Choose an option',
}: Props) {
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false),
    [active, setActive] = useState(-1),
    [position, setPosition] = useState<CSSProperties>({});
  const search = useRef({ text: '', time: 0 });
  const selected = options.findIndex((o) => o.value === value);
  const unavailable = disabled || !options.some((o) => !o.disabled);
  const first = options.findIndex((o) => !o.disabled);
  const last = options.reduce((index, o, i) => (o.disabled ? index : i), -1);
  const close = () => setOpen(false);
  function show(index = selected >= 0 && !options[selected].disabled ? selected : first) {
    if (unavailable) return;
    setActive(index);
    setOpen(true);
  }
  function choose(index: number) {
    const item = options[index];
    if (!item || item.disabled) return;
    close();
    trigger.current?.focus({ preventScroll: true });
    if (item.value !== value) onChange(item.value);
  }
  function step(index: number, direction: number) {
    for (let j = 1; j <= options.length; j++) {
      const next = (index + direction * j + options.length * 2) % options.length;
      if (!options[next].disabled) return next;
    }
    return index;
  }
  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (unavailable) return;
    const k = event.key;
    if (k === 'Tab') {
      close();
      return;
    }
    if (k === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Home' || k === 'End') {
      event.preventDefault();
      const direction = k === 'ArrowUp' ? -1 : 1;
      const index =
        k === 'Home'
          ? first
          : k === 'End'
            ? last
            : open
              ? step(active, direction)
              : selected >= 0
                ? selected
                : direction === 1
                  ? first
                  : last;
      if (open) setActive(index);
      else show(index);
      return;
    }
    if (k === 'Enter' || k === ' ') {
      event.preventDefault();
      if (open) choose(active);
      else show();
      return;
    }
    if (k.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const now = Date.now();
      search.current = {
        text: (now - search.current.time > 750 ? '' : search.current.text) + k.toLocaleLowerCase(),
        time: now,
      };
      let match = options.findIndex(
        (o) => !o.disabled && o.label.toLocaleLowerCase().startsWith(search.current.text),
      );
      if (match < 0) {
        search.current.text = k.toLocaleLowerCase();
        match = options.findIndex(
          (o) => !o.disabled && o.label.toLocaleLowerCase().startsWith(search.current.text),
        );
      }
      if (match >= 0) {
        if (open) setActive(match);
        else show(match);
      }
    }
  }
  useEffect(() => {
    if (unavailable) setOpen(false);
  }, [unavailable]);
  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    function place() {
      const el = trigger.current;
      if (!el) return;
      const rect = el.getBoundingClientRect(),
        style = getComputedStyle(el),
        viewport = window.visualViewport;
      const viewWidth = viewport?.width || window.innerWidth,
        viewHeight = viewport?.height || window.innerHeight;
      const below = viewHeight - rect.bottom - 12,
        above = rect.top - 12;
      const upward = below < 180 && above > below;
      const height = Math.max(60, Math.min(320, upward ? above : below));
      const width = Math.max(0, Math.min(Math.max(rect.width, 170), viewWidth - 16));
      setPosition({
        position: 'fixed',
        left: Math.max(8, Math.min(rect.left, viewWidth - width - 8)),
        width,
        maxHeight: height,
        ...(upward ? { bottom: viewHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
        '--pip-primary': style.getPropertyValue('--pip-primary').trim() || '#8250b8',
        '--pip-secondary': style.getPropertyValue('--pip-secondary').trim() || '#9857b9',
        '--pip-bg': style.getPropertyValue('--pip-bg').trim() || '#faf3ff',
      } as CSSProperties & Record<'--pip-primary' | '--pip-secondary' | '--pip-bg', string>);
    }
    place();
    function outside(e: PointerEvent) {
      if (
        e.target instanceof Node &&
        !trigger.current?.contains(e.target) &&
        !menu.current?.contains(e.target)
      )
        setOpen(false);
    }
    function scroll(e: Event) {
      if (e.target instanceof Node && menu.current?.contains(e.target)) return;
      place();
    }
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', scroll, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', scroll, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    const list = menu.current,
      option = list?.querySelector<HTMLElement>('[data-index="' + active + '"]');
    if (!list || !option) return;
    const top = option.offsetTop,
      bottom = top + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight)
      list.scrollTop = bottom - list.clientHeight;
  }, [open, active]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="pip-select-trigger"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open && active >= 0 ? id + '-option-' + active : undefined}
        disabled={unavailable}
        onClick={() => (open ? close() : show())}
        onKeyDown={keyDown}
        onBlur={(e) => {
          if (!menu.current?.contains(e.relatedTarget as Node)) close();
        }}
      >
        <span className="pip-select-value">{options[selected]?.label || placeholder}</span>
        <svg
          aria-hidden="true"
          className="pip-select-chevron"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={id}
            className="pip-select-menu"
            style={position}
            role="listbox"
            aria-label={label}
            onMouseDown={(e) => e.preventDefault()}
          >
            {options.map((o, i) => (
              <button
                key={o.value}
                type="button"
                id={id + '-option-' + i}
                data-index={i}
                role="option"
                aria-selected={value === o.value}
                disabled={o.disabled}
                tabIndex={-1}
                className={'pip-select-option' + (active === i ? ' is-active' : '')}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse' && !o.disabled) setActive(i);
                }}
                onClick={() => choose(i)}
              >
                <span>{o.label}</span>
                {value === o.value && (
                  <span aria-hidden="true" className="pip-select-check">
                    ✓
                  </span>
                )}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
