import {
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import BreakReturnConfetti from './BreakReturnConfetti';
import BeatTheSong, { BeatSongButton } from './BeatTheSong';
import { IdleSignOut, WhosPlaying } from './SharedTablet';
import { saveTabletKids, tabletKids, type TabletKid } from './shared-tablet';
import AnimatedButton from './AnimatedButton';
import ThemedSelect from './ThemedSelect';
import pipLogoShading from './fonts/Pip-Pillow-logo.svg';
import {
  COMPLETION_SOUNDS,
  prepareCompletionAudio,
  playPipCompletionSound,
  playBarSound,
  type CompletionSound,
} from './completion-sounds';
import { setButtonVolume, previewButtonSound, buttonGain } from './button-sounds';
import { speak, stopSpeaking, preloadSpeech, clearSpeechCache } from './pip-voice';
import { PipIcon, pipIconGroups, pipIconLabel, pipIconUrl, starText } from './pip-icons';

// Keep the old preview picker hidden; authenticated account switching is shown instead.
const featureFlags = { childAccountPreview: false, gamesReadPageFooter: false };
type Page = 'Home' | 'Chores' | 'Rewards' | 'Games' | 'Profile';
type SettingsTab = 'display' | 'sound' | 'children' | 'rewards' | 'account';
type VoicePreferences = {
  speech_voice?: string;
  speech_rate?: number;
  speech_pitch?: number;
  button_volume?: number;
};
type Profile = VoicePreferences & {
  show_speaker_buttons?: boolean;
  id: string;
  display_name: string;
  emoji: string;
  theme: string;
  avatar_media_id: string | null;
  role: 'parent' | 'child';
  family_id: string;
};
type Child = VoicePreferences & {
  id: string;
  display_name: string;
  emoji: string;
  theme: string;
  avatar_media_id: string | null;
  login?: string;
  setup_pending?: boolean;
  currency_id: string;
  require_chore_approval: boolean;
  require_redemption_approval: boolean;
  saving_for_goal_id?: string | null;
};
type Item = {
  id: string;
  child_id?: string;
  chore_id?: string;
  name: string;
  icon: string | null;
  color: string;
  points: number;
  media_id: string | null;
  status?: string | null;
  recurrence?: string;
  starts_on?: string;
  ends_on?: string | null;
  currency_id?: string;
  all_children?: boolean;
  assigned_names?: string[];
  days?: number[];
  scheduled_today?: boolean;
  shared?: boolean;
  completed_by_child_id?: string | null;
  completed_by_name?: string | null;
  completion_id?: string | null;
  repeatable?: boolean;
  reward_pending?: boolean;
  bonus_mode?: 'none' | 'manual' | 'daily' | 'weekly';
  daily_limit?: number;
  times_done?: number;
  times_waiting?: number;
  latest_status?: string | null;
  bonus_ready?: boolean;
};
type Currency = { id: string; name: string; symbol: string; kind: string; minor_units: number };
type ApprovalEntry = {
  id: string;
  name: string;
  points: number;
  child_id: string;
  child_name: string;
  child_emoji: string;
  currency_id: string;
};
type FamilyApprovals = {
  chores: (ApprovalEntry & { day: string })[];
  rewards: (ApprovalEntry & { status: 'pending' | 'approved' })[];
};
type FamilyBalance = {
  child_id: string;
  currency_id: string;
  balance: number;
  today: number;
  lifetime: number;
};
type RewardHistory = {
  id: string;
  child_id?: string;
  name: string;
  icon?: string | null;
  points: number;
  status: string;
  symbol: string;
  minor_units: number;
  created_at: string;
};
type BalanceChange = {
  id: string;
  child_id: string;
  child_name: string;
  child_emoji: string;
  amount: number;
  kind: 'adjustment' | 'bonus';
  note: string | null;
  created_at: string;
  currency_id: string;
  currency_name: string;
  currency_kind: string;
  symbol: string;
  minor_units: number;
};
type BalanceHistoryPage = { entries: BalanceChange[]; nextCursor: string | null };
type Dashboard = {
  adjustmentHistory?: BalanceHistoryPage;
  previewCanWrite?: boolean;
  familyGoals?: Item[];
  familyRedemptions?: RewardHistory[];
  familyBalances?: FamilyBalance[];
  familyApprovals?: FamilyApprovals;
  familyAssignments?: Item[];
  user: Profile;
  family: { id: string; name: string; timezone: string; completion_sound: CompletionSound };
  children: Child[];
  currencies: Currency[];
  currency?: Currency;
  child: Child | null;
  chores: Item[];
  choreLibrary?: Item[];
  pastChores?: PastChore[];
  goals: Item[];
  pending: { id: string; name: string; points: number; day: string }[];
  redemptions: RewardHistory[];
  balance: number;
  today: number;
  lifetime: number;
};
type ItemKind = 'chore' | 'goal';
type PastChore = { id: string; name: string; icon: string | null; color: string; points: number; in_use: boolean };
type ChoreState = 'todo' | 'pending' | 'completed' | 'unavailable';
function choreState(item: Item): ChoreState {
  if (item.status === 'approved') return 'completed';
  if (item.status === 'pending') return 'pending';
  return item.scheduled_today === false ? 'unavailable' : 'todo';
}
const choreStateRank: Record<ChoreState, number> = {
  todo: 0,
  unavailable: 1,
  pending: 2,
  completed: 3,
};
function orderedChores(items: Item[], state: (item: Item) => ChoreState = choreState) {
  return [...items].sort((a, b) => choreStateRank[state(a)] - choreStateRank[state(b)]);
}
function choreCardStyle(item: Item, state: ChoreState): CSSProperties {
  return {
    '--pip-control-color': item.color,
  } as CSSProperties;
}
const choreColors = [
  ['Pink', '#ff8fbd'],
  ['Coral', '#ff8a80'],
  ['Peach', '#ffab5e'],
  ['Yellow', '#ffd43b'],
  ['Mint', '#63d996'],
  ['Teal', '#4fd1d1'],
  ['Sky', '#5cbcff'],
  ['Blue', '#8298ff'],
  ['Lavender', '#b48cf7'],
];
const tabs: [Page, string][] = [
  ['Home', 'pip:house'],
  ['Chores', 'pip:broom'],
  ['Rewards', 'pip:rewards'],
  ['Games', 'pip:games'],
  ['Profile', '🌱'],
];
const pictures = [
  '🐱',
  '🦊',
  '🐸',
  '🦄',
  '🐙',
  '🐼',
  '🦋',
  '🌈',
  '🐉',
  '⭐',
  '🍓',
  '🐝',
  '🚀',
  '🍉',
  '🐢',
  '🎈',
];
function PipLogo() {
  return (
    <h1 aria-label="Pip.">
      <span
        className="pip-logo-art"
        aria-hidden="true"
        style={{ '--pip-logo': `url("${pipLogoShading}")` } as CSSProperties}
      />
    </h1>
  );
}

const themes = {
  lavender: { name: 'Lavender', primary: '#8250b8', secondary: '#9857b9', bg: '#faf3ff' },
  bubblegum: { name: 'Bubblegum', primary: '#db2777', secondary: '#ec4899', bg: '#fff0f6' },
  ocean: { name: 'Ocean', primary: '#0369a1', secondary: '#0891b2', bg: '#edf8ff' },
  mint: { name: 'Mint', primary: '#047857', secondary: '#0d9488', bg: '#edfdf4' },
  sunshine: { name: 'Sunshine', primary: '#b45309', secondary: '#d97706', bg: '#fff8e7' },
  midnight: { name: 'Midnight', primary: '#1e293b', secondary: '#475569', bg: '#e2e8f0' },
  peach: { name: 'Peach', primary: '#c2410c', secondary: '#fb923c', bg: '#fff1e6' },
  rose: { name: 'Rose', primary: '#be123c', secondary: '#fb7185', bg: '#fff1f2' },
};

// Session selection is tab-local; the actual session token stays in an HttpOnly cookie.
let accountContext = sessionStorage.getItem('pip.accountContext') || '';
let pendingChildSwitch: Promise<void> | null = null;
function selectAccountContext(context: string) {
  accountContext = context;
  if (context) sessionStorage.setItem('pip.accountContext', context);
  else sessionStorage.removeItem('pip.accountContext');
}
async function request<T = unknown>(
  path: string,
  body?: object,
  signal?: AbortSignal,
  testChildId?: string,
): Promise<T> {
  const response = await fetch('/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(accountContext ? { 'X-Pip-Account-Context': accountContext } : {}),
      ...(testChildId ? { 'X-Pip-Test-Child': testChildId } : {}),
    },
    credentials: 'same-origin',
    cache: 'no-store',
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw Object.assign(new Error(data?.error || 'Cannot connect to Pip. Check the server.'), {
      status: response.status,
    });
  return data as T;
}
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const isStarCurrency = (currency?: Currency) =>
  !currency ||
  (currency.minor_units === 0 &&
    ((currency.symbol === 'pts' && (!currency.name || currency.name === 'Points')) ||
      (currency.symbol === 'stars' && (!currency.name || currency.name === 'Stars'))));
function StatText({ icon, label, unit, children }: { icon: string; label: string; unit?: string; children: ReactNode }) {
  return (
    <>
      <img className="card-icon" src={icon} alt="" />
      <span className="balance-metric-label">{label}</span>
      {unit === 'stars' ? (
        <span className="card-star-row">
          {children}
          <img className="pip-star" src={pipIconUrl('star')} alt="stars" />
        </span>
      ) : (
        <>
          {children}
          <small className="card-unit">{unit}</small>
        </>
      )}
    </>
  );
}
// Squishy wiggle when a child taps the reward bar or progress bar.
function playBar(card: HTMLElement) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  card.querySelector('progress')?.animate(
    { scale: ['1 1', '1.04 1.7', '0.97 0.8', '1.01 1.2', '1 1'] },
    { duration: 600, easing: 'ease-out' },
  );
  card.querySelectorAll('.reward-marker').forEach((marker, index) => {
    marker.animate(
      { translate: ['0 0', '0 -14px', '0 3px', '0 0'], rotate: ['0deg', '-14deg', '12deg', '0deg'] },
      { duration: 600, delay: index * 90, easing: 'ease-out' },
    );
  });
}
// Tapping a prize on a rewards bar says its name and nothing else. The tap stops here, so
// it doesn't also wiggle the whole bar or flip the chore card underneath.
function sayReward(event: SyntheticEvent, name: string) {
  event.stopPropagation();
  void speak(name);
}
function RewardBar({ goals, balance, currency }: { goals: Item[]; balance: number; currency?: Currency }) {
  // Have the names ready before the first tap.
  const names = goals.map((g) => g.name).join('\n');
  useEffect(() => {
    const cancels = names.split('\n').map(preloadSpeech);
    return () => cancels.forEach((cancel) => cancel?.());
  }, [names]);
  const max = Math.max(1, ...goals.map((g) => g.points));
  const unit = 10 ** (currency?.minor_units || 0);
  // Pick a round counting step (1, 2, 5, 10...) so there are never too many numbers to fit.
  const rough = max / unit / 5;
  const base = 10 ** Math.floor(Math.log10(Math.max(1, rough)));
  const step = ([1, 2, 5, 10].find((n) => n * base >= rough) || 10) * base * unit;
  const numbers: number[] = [];
  for (let n = 0; n < max - step / 2; n += step) numbers.push(n);
  numbers.push(max);
  const rowEnds: number[] = [];
  const markers = [...goals]
    .sort((x, y) => x.points - y.points)
    .map((g) => {
      const at = (g.points / max) * 100;
      // Rewards with close prices drop to another row so the emojis don't overlap.
      let row = rowEnds.findIndex((end) => at - end >= 18);
      if (row < 0) row = rowEnds.length;
      rowEnds[row] = at;
      return { g, at, row };
    });
  return (
    <div className="reward-bar" style={{ '--reward-rows': rowEnds.length } as CSSProperties}>
      <progress aria-label="Progress toward rewards" max={max} value={Math.max(0, Math.min(balance, max))} />
      {numbers.map((n) => (
        <span key={n} className="reward-number" style={{ left: (n / max) * 100 + '%' }} aria-hidden="true">
          {n / unit}
        </span>
      ))}
      {markers.map(({ g, at, row }) => (
        <span
          key={g.id}
          className={'reward-marker' + (balance >= g.points ? ' is-reached' : '')}
          style={{ left: at + '%', '--reward-row': row } as CSSProperties}
          role="button"
          tabIndex={0}
          aria-label={g.name}
          onClick={(e) => sayReward(e, g.name)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            sayReward(e, g.name);
          }}
        >
          <PipIcon value={g.icon || '🎁'} />
        </span>
      ))}
    </div>
  );
}
// The one reward a child is saving for. Its picture colors in from the bottom as they earn.
function SavingFor({
  goals,
  savedId,
  balance,
  currency,
  busy,
  speech,
  onPick,
}: {
  goals: Item[];
  savedId?: string | null;
  balance: number;
  currency?: Currency;
  busy: boolean;
  speech: (goal: Item) => string;
  onPick: (id: string) => Promise<boolean>;
}) {
  const [choosing, setChoosing] = useState(false);
  const goal = goals.find((g) => g.id === savedId);
  const picking = choosing || !goal;
  const have = goal ? Math.max(0, Math.min(balance, goal.points)) : 0;
  const empty = goal ? 100 - (have / goal.points) * 100 : 100;
  const picture = goal && <PipIcon value={goal.icon || '🎁'} />;
  return (
    <section className={'panel saving-card' + (goal && !empty ? ' is-full' : '')}>
      <div className="saving-heading">
        <h2>{picking ? 'Save for what?' : 'Saving for'}</h2>
        <SpeakButton
          compact
          label="Read what you are saving for"
          text={picking ? 'Pick something to save for!' : speech(goal)}
        />
      </div>
      {picking ? (
        <div className="saving-choices">
          {goals.map((g) => (
            <button
              type="button"
              key={g.id}
              className="saving-choice"
              aria-label={g.name}
              aria-pressed={g.id === savedId}
              disabled={busy}
              onClick={async () => {
                void speak(g.name);
                if (g.id === savedId || (await onPick(g.id))) setChoosing(false);
              }}
            >
              <PipIcon value={g.icon || '🎁'} />
            </button>
          ))}
        </div>
      ) : (
        <div className="saving-goal">
          <button
            type="button"
            className="saving-picture"
            aria-label={'Hear about ' + goal.name}
            onClick={() => void speak(speech(goal))}
          >
            <span className="saving-picture-empty" aria-hidden="true">
              {picture}
            </span>
            <span
              className="saving-picture-full"
              style={{ clipPath: 'inset(' + empty + '% 0 0 0)' }}
              aria-hidden="true"
            >
              {picture}
            </span>
          </button>
          <div className="saving-details">
            <strong>{goal.name}</strong>
            <span>
              {isStarCurrency(currency) ? have.toLocaleString() : format(have, currency)}/{starText(format(goal.points, currency))}
            </span>
          </div>
          {goals.length > 1 && (
            <button type="button" className="saving-change" onClick={() => setChoosing(true)}>
              <img src={pipIconUrl('rewards')} alt="" />
              Change
            </button>
          )}
        </div>
      )}
    </section>
  );
}
// Card-back version of the rewards bar: the nearest prizes on one short line.
// Solid fill is earned; the striped part is still waiting for approval.
function MiniRewardBar({
  goals,
  balance,
  waiting,
}: {
  goals: Item[];
  balance: number;
  waiting: number;
}) {
  const sorted = [...goals].sort((x, y) => x.points - y.points);
  const found = sorted.findIndex((g) => g.points > balance);
  const next = found < 0 ? sorted.length - 1 : found;
  const near = sorted.slice(Math.max(0, next - 1), next + 2);
  const max = Math.max(1, near[near.length - 1].points);
  // The next prize always shows; its neighbors only if their icons won't overlap.
  const markers = [sorted[next]];
  for (const g of near)
    if (markers.every((m) => Math.abs(m.points - g.points) / max >= 0.38)) markers.push(g);
  const width = (v: number) => (Math.max(0, Math.min(v, max)) / max) * 100 + '%';
  return (
    <span className="mini-reward-bar">
      <span className="mini-reward-track">
        <span
          className="mini-reward-line"
          role="progressbar"
          aria-label="Progress toward rewards"
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={Math.max(0, Math.min(balance, max))}
        >
          <span className="mini-reward-waiting" style={{ width: width(balance + waiting) }} />
          <span className="mini-reward-earned" style={{ width: width(balance) }} />
        </span>
        {markers.map((g) => (
          <span
            key={g.id}
            className={'reward-marker' + (balance >= g.points ? ' is-reached' : '')}
            style={{ left: (g.points / max) * 100 + '%' }}
            role="button"
            aria-label={g.name}
            onClick={(e) => sayReward(e, g.name)}
          >
            <PipIcon value={g.icon || '🎁'} />
          </span>
        ))}
      </span>
    </span>
  );
}
function BalanceAmount({ value, currency, hideIcon = false }: { value: number; currency?: Currency; hideIcon?: boolean }) {
  return (
    <strong className="balance-metric-amount" aria-label={format(value, currency)}>
      {isStarCurrency(currency) ? (
        <>
          {!hideIcon && (
            <span className="balance-currency-icon" aria-hidden="true">
              <img className="pip-star" src={pipIconUrl('star')} alt="" />
            </span>
          )}
          <span className="balance-quantity">{value.toLocaleString()}</span>
        </>
      ) : (
        <>
          {!hideIcon && (
            <span className="balance-currency-icon" aria-hidden="true">
              {currency?.symbol}
            </span>
          )}
          <span className="balance-quantity">
            {currency?.minor_units
              ? (value / 10 ** currency.minor_units).toFixed(currency.minor_units)
              : value.toLocaleString()}
          </span>
        </>
      )}
    </strong>
  );
}
const currencyLabel = (currency?: Currency) =>
  isStarCurrency(currency) ? 'stars' : currency!.symbol;
const currencyName = (currency: Currency) => (isStarCurrency(currency) ? 'Stars' : currency.name);
const format = (value: number, currency?: Currency) =>
  isStarCurrency(currency)
    ? value.toLocaleString() + ' ' + (value === 1 ? 'star' : 'stars')
    : currency?.minor_units
      ? (value / 10 ** currency.minor_units).toFixed(currency.minor_units) + ' ' + currency.symbol
      : value.toLocaleString() + ' ' + currencyLabel(currency);
const adjustmentAmount = (r: BalanceChange) =>
  (r.amount > 0 ? '+' : '−') +
  format(Math.abs(r.amount), {
    id: r.currency_id,
    name: r.currency_name,
    kind: r.currency_kind,
    symbol: r.symbol,
    minor_units: r.minor_units,
  });
const adjustmentSpeech = (r: BalanceChange) =>
  (r.note || 'Parent adjustment') +
  '. ' +
  format(Math.abs(r.amount), {
    id: r.currency_id,
    name: r.currency_name,
    kind: r.currency_kind,
    symbol: r.symbol,
    minor_units: r.minor_units,
  }) +
  (r.amount > 0 ? ' added.' : ' deducted.');
const toMinor = (value: string, currency?: Currency) =>
  Math.round(Number(value) * 10 ** (currency?.minor_units || 0));
function requestKey() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return (
    h.slice(0, 8) +
    '-' +
    h.slice(8, 12) +
    '-' +
    h.slice(12, 16) +
    '-' +
    h.slice(16, 20) +
    '-' +
    h.slice(20)
  );
}
const emojiGroups = [
  {
    name: 'Favorites',
    items: [
      '🌱',
      '⭐',
      '🌟',
      '🌈',
      '❤️',
      '💜',
      '💖',
      '💙',
      '💚',
      '💛',
      '🩷',
      '✨',
      '🎀',
      '🦄',
      '🦋',
      '🌸',
      '🌻',
      '🍓',
      '🍉',
      '🎈',
      '🎉',
      '😃',
      '😊',
      '😎',
      '🤩',
      '🥰',
    ],
  },
  {
    name: 'Animals',
    items: [
      '🐱',
      '🐶',
      '🦊',
      '🐸',
      '🐼',
      '🐰',
      '🐻',
      '🐨',
      '🐯',
      '🦁',
      '🐵',
      '🐧',
      '🐙',
      '🐢',
      '🐝',
      '🐉',
      '🐹',
      '🐭',
      '🦔',
      '🦎',
      '🐍',
      '🐠',
      '🐟',
      '🐬',
      '🐳',
      '🦈',
      '🦀',
      '🐌',
      '🐞',
      '🦜',
      '🦉',
      '🦆',
      '🐥',
      '🐔',
      '🐴',
      '🐮',
      '🐷',
      '🐑',
      '🐐',
      '🦒',
      '🐘',
      '🦓',
      '🦖',
      '🦕',
      '🦦',
      '🦥',
      '🦝',
      '🐾',
    ],
  },
  {
    name: 'Chores',
    items: [
      '🧹',
      '🧺',
      '🧽',
      '🧼',
      '🫧',
      '🪥',
      '🛏️',
      '🛋️',
      '🧸',
      '👕',
      '👖',
      '🧦',
      '👟',
      '🧥',
      '🍽️',
      '🥣',
      '🥄',
      '🍴',
      '🗑️',
      '♻️',
      '🚿',
      '🛁',
      '🚽',
      '🧻',
      '🧴',
      '🪣',
      '🧤',
      '🧯',
      '🪟',
      '🚪',
      '🪑',
      '🧰',
      '🪛',
      '🔧',
      '🛠️',
      '🪴',
      '🌿',
      '💧',
      '🐾',
      '🥫',
      '🦴',
      '🧃',
      '📦',
      '🧊',
    ],
  },
  {
    name: 'Food',
    items: [
      '🍎',
      '🍏',
      '🍐',
      '🍊',
      '🍋',
      '🍌',
      '🍇',
      '🍓',
      '🫐',
      '🍒',
      '🍑',
      '🥭',
      '🍍',
      '🥝',
      '🍉',
      '🥑',
      '🥕',
      '🥦',
      '🌽',
      '🥒',
      '🍅',
      '🥔',
      '🍞',
      '🥐',
      '🧀',
      '🥚',
      '🥓',
      '🥞',
      '🧇',
      '🍔',
      '🍟',
      '🍕',
      '🌭',
      '🥪',
      '🌮',
      '🍝',
      '🍜',
      '🍚',
      '🍿',
      '🍩',
      '🍪',
      '🎂',
      '🍰',
      '🧁',
      '🍫',
      '🍬',
      '🍭',
      '🍦',
      '🥛',
      '🧃',
      '🧋',
    ],
  },
  {
    name: 'School',
    items: [
      '📚',
      '📖',
      '📕',
      '📗',
      '📘',
      '📓',
      '📒',
      '✏️',
      '🖍️',
      '🖊️',
      '📝',
      '📏',
      '📐',
      '✂️',
      '🎒',
      '🖌️',
      '🎨',
      '🧮',
      '🔤',
      '🔢',
      '🏫',
      '💻',
      '🖥️',
      '⌨️',
      '🔬',
      '🧪',
      '🧬',
      '🌎',
      '🗺️',
      '💡',
      '🏅',
      '🏆',
    ],
  },
  {
    name: 'Play',
    items: [
      '🧸',
      '🪀',
      '🪁',
      '🧩',
      '🎮',
      '🕹️',
      '🎲',
      '🃏',
      '♟️',
      '⚽',
      '🏀',
      '🏈',
      '⚾',
      '🎾',
      '🏐',
      '🏓',
      '🏸',
      '🥏',
      '🛝',
      '🛹',
      '🛼',
      '🚲',
      '🛴',
      '🏊',
      '🤸',
      '🩰',
      '🎵',
      '🎶',
      '🎤',
      '🎸',
      '🎹',
      '🥁',
      '🎻',
      '🎭',
      '🎬',
      '🎡',
      '🎢',
      '🎠',
    ],
  },
  {
    name: 'Rewards',
    items: [
      '🎁',
      '🎀',
      '🎟️',
      '🏆',
      '🏅',
      '🥇',
      '🎉',
      '🎊',
      '🎈',
      '🛍️',
      '🧸',
      '🍦',
      '🍬',
      '🍭',
      '🍕',
      '🍿',
      '🎮',
      '🎨',
      '🎬',
      '🎡',
      '🛝',
      '🚀',
      '🧩',
      '👑',
      '💎',
      '⭐',
      '🌟',
      '💖',
    ],
  },
  {
    name: 'Nature',
    items: [
      '🌳',
      '🌲',
      '🌴',
      '🌱',
      '🌿',
      '🍀',
      '☘️',
      '🍃',
      '🍂',
      '🍁',
      '🌵',
      '🪴',
      '🌷',
      '🌹',
      '🌺',
      '🌸',
      '🌼',
      '🌻',
      '🍄',
      '🪨',
      '🐚',
      '🌊',
      '💧',
      '❄️',
      '☃️',
      '☀️',
      '🌤️',
      '⛅',
      '☁️',
      '🌧️',
      '⛈️',
      '🌩️',
      '🌈',
      '🌙',
      '🌛',
      '🌕',
      '⭐',
      '🌟',
      '🪐',
      '🌍',
      '🔥',
    ],
  },
  {
    name: 'Places & travel',
    items: [
      '🏠',
      '🏡',
      '🏘️',
      '🏫',
      '🏥',
      '🏪',
      '🏬',
      '🏦',
      '🏰',
      '🏕️',
      '⛺',
      '🏖️',
      '🏝️',
      '🏔️',
      '🏞️',
      '🛣️',
      '🚗',
      '🚕',
      '🚌',
      '🚐',
      '🚚',
      '🚒',
      '🚑',
      '🚓',
      '🚜',
      '🚲',
      '🚂',
      '🚆',
      '✈️',
      '🚁',
      '🚀',
      '⛵',
      '🚤',
      '🚢',
    ],
  },
  {
    name: 'People & feelings',
    items: [
      '😀',
      '😄',
      '😁',
      '😊',
      '🙂',
      '🙃',
      '😉',
      '😍',
      '🥰',
      '😘',
      '😋',
      '😎',
      '🤩',
      '🥳',
      '😴',
      '😮',
      '😯',
      '😢',
      '😭',
      '😡',
      '😤',
      '😟',
      '😨',
      '🤔',
      '😇',
      '🤗',
      '🤫',
      '🤭',
      '🫣',
      '🤷',
      '🙋',
      '🙆',
      '🙅',
      '👍',
      '👎',
      '👏',
      '🙌',
      '🤝',
      '🫶',
      '💪',
      '👶',
      '🧒',
      '👧',
      '👦',
      '👩',
      '👨',
      '🧑',
      '👵',
      '👴',
    ],
  },
  {
    name: 'Clothes & things',
    items: [
      '👕',
      '👚',
      '👖',
      '👗',
      '🩳',
      '🧥',
      '🧦',
      '👟',
      '👞',
      '🥾',
      '🧢',
      '🎩',
      '👒',
      '👑',
      '🧤',
      '🧣',
      '🎀',
      '👜',
      '🎒',
      '👓',
      '🕶️',
      '⌚',
      '📱',
      '💻',
      '🎧',
      '🔔',
      '⏰',
      '🕰️',
      '🔑',
      '🔒',
      '🔓',
      '🔦',
      '🔋',
      '🕯️',
      '🪞',
      '🪮',
      '💄',
      '🧴',
      '📷',
      '🧸',
      '🪆',
    ],
  },
  {
    name: 'Health & routines',
    items: [
      '🪥',
      '🧼',
      '🧴',
      '🚿',
      '🛁',
      '🚽',
      '🧻',
      '🛏️',
      '😴',
      '🥛',
      '💧',
      '🍎',
      '🥗',
      '🏃',
      '🚶',
      '🧘',
      '🩹',
      '🩺',
      '🌡️',
      '💊',
      '🦷',
      '🦴',
      '👂',
      '👁️',
      '🫁',
      '❤️',
      '🫀',
      '🧠',
    ],
  },
  {
    name: 'Currency',
    items: [
      '⭐',
      '🌟',
      '🪙',
      '💎',
      '💰',
      '💵',
      '💸',
      '🪄',
      '❤️',
      '💜',
      '🍀',
      '🦋',
      '🌈',
      '⚡',
      '🔮',
      '👑',
      '🏆',
      '🥇',
      '🎟️',
      '$',
      '¢',
      '£',
      '€',
      '¥',
    ],
  },
  {
    name: 'Symbols',
    items: [
      '✅',
      '☑️',
      '❌',
      '❗',
      '❓',
      '➕',
      '➖',
      '✖️',
      '➡️',
      '⬅️',
      '⬆️',
      '⬇️',
      '🔄',
      '🔔',
      '🔕',
      '🔊',
      '🔇',
      '⏯️',
      '▶️',
      '⏸️',
      '⏹️',
      '⏳',
      '⌛',
      '🕒',
      '🔴',
      '🟠',
      '🟡',
      '🟢',
      '🔵',
      '🟣',
      '🟤',
      '⚫',
      '⚪',
      '🟩',
      '🟦',
      '🟪',
      '🟥',
      '🔶',
      '🔷',
      '🔺',
      '🔻',
      '💯',
    ],
  },
];
function EmojiChooser({
  label,
  value,
  onChange,
  maxLength = 32,
  initialGroup = 'Favorites',
  required = false,
  disabled = false,
  icons,
}: {
  icons?: 'chore' | 'reward';
  label: string;
  value: string;
  onChange: (v: string) => void;
  maxLength?: number;
  initialGroup?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [group, setGroup] = useState(icons ? (icons === 'chore' ? 'Cleaning' : 'Basics') : initialGroup);
  // Chores use only Pip icons. Rewards keep emojis until there are Pip reward icons.
  const groups =
    icons === 'chore'
      ? pipIconGroups
      : icons === 'reward'
        ? [...pipIconGroups, ...emojiGroups]
        : emojiGroups;
  const options = groups.find((g) => g.name === group)?.items || groups[0].items;
  const noun = icons ? 'icon' : maxLength === 8 ? 'symbol' : 'emoji';
  return (
    <fieldset className="emoji-chooser" disabled={disabled}>
      <legend>{label}</legend>
      <div className="emoji-chooser-summary">
        <span
          className="emoji-chooser-current"
          aria-label={value ? 'Selected ' + pipIconLabel(value) : 'Nothing selected'}
        >
          {value ? icons ? <PipIcon value={value} /> : value : '＋'}
        </span>
        <button
          type="button"
          className="emoji-chooser-trigger"
          aria-expanded={open}
          onClick={() => setOpen((x) => !x)}
        >
          {open ? 'Close picker' : 'Choose ' + noun}{' '}
          {open ? '▴' : '▾'}
        </button>
      </div>
      {open && (
        <div className="emoji-chooser-panel">
          <div className="emoji-chooser-tabs" aria-label="Categories">
            {groups.map((g) => (
              <button
                key={g.name}
                type="button"
                aria-pressed={group === g.name}
                onClick={() => setGroup(g.name)}
              >
                {g.name}
              </button>
            ))}
          </div>
          <div className="emoji-grid">
            {options
              .filter((e) => e.length <= maxLength)
              .map((e) => (
                <button
                  type="button"
                  key={e}
                  aria-label={'Choose ' + pipIconLabel(e)}
                  title={pipIconLabel(e)}
                  aria-pressed={value === e}
                  onClick={() => {
                    onChange(e);
                    setOpen(false);
                  }}
                >
                  <PipIcon value={e} />
                </button>
              ))}
          </div>
        </div>
      )}
      {icons !== 'chore' && (
      <label className="emoji-chooser-custom">
        Or enter a custom {maxLength === 8 ? 'symbol' : 'emoji'}
        <input
          required={required}
          maxLength={maxLength}
          value={value.startsWith('pip:') ? '' : value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={maxLength === 8 ? '⭐' : '🌈'}
        />
      </label>
      )}
    </fieldset>
  );
}

function SpeakButton({
  text,
  label = 'Read aloud',
  compact = false,
  className = '',
}: {
  text: string;
  label?: string;
  compact?: boolean;
  className?: string;
}) {
  const [voiceState, setVoiceState] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle');
  const speechButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = speechButton.current;
    if (!node || node.closest('.hide-read-aloud')) return;
    return preloadSpeech(text);
  }, [text]);
  const actualLabel =
    voiceState === 'loading'
      ? 'Preparing Pip’s voice'
      : voiceState === 'error'
        ? 'Voice unavailable. Tap to retry'
        : label;
  return (
    <button
      ref={speechButton}
      type="button"
      className={
        'speak-button read-aloud-control ' +
        (compact ? 'is-compact ' : '') +
        className +
        ' voice-' +
        voiceState
      }
      title={actualLabel}
      aria-label={actualLabel}
      aria-busy={voiceState === 'loading'}
      onClick={(e) => {
        e.stopPropagation();
        void speak(text, setVoiceState);
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M11 5 6 9H3v6h3l5 4V5Z" />
        <path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" />
      </svg>
      {!compact && <span>{actualLabel}</span>}
      {compact && voiceState === 'error' && (
        <span className="voice-retry-mark" aria-hidden="true">
          !
        </span>
      )}
    </button>
  );
}

/** Temporary, self-contained toy for Games; no collection or persistence yet. */
const dumplingSoundUrls = {
  squish: new URL('./assets/dumpling-squish.mp3', import.meta.url).href,
  fart: new URL('./assets/dumpling-fart.mp3', import.meta.url).href,
  squeak: new URL('./assets/dumpling-squeak.mp3', import.meta.url).href,
};
type DumplingSound = keyof typeof dumplingSoundUrls;
function savedDumplingSound(profileId: string): DumplingSound {
  try {
    const choice = localStorage.getItem('pip.dumplingSound.' + profileId);
    return choice === 'fart' || choice === 'squeak' ? choice : 'squish';
  } catch {
    return 'squish';
  }
}
function savedDumplingClicks(key: string) {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isSafeInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}
function RainbowDumpling({ volume, profileId }: { volume: number; profileId: string }) {
  const storageKey = 'pip.dumplingClicks.' + profileId;
  const [sound, setSound] = useState<DumplingSound>(() => savedDumplingSound(profileId));
  const [soundsOpen, setSoundsOpen] = useState(false);
  const chosenSound = useRef(sound);
  function chooseSound(choice: DumplingSound) {
    chosenSound.current = choice;
    setSound(choice);
    setSoundsOpen(false);
    try {
      localStorage.setItem('pip.dumplingSound.' + profileId, choice);
    } catch {}
  }
  const [clickCount, setClickCount] = useState(() => savedDumplingClicks(storageKey));
  const countRef = useRef(clickCount);
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === storageKey) {
        countRef.current = Math.max(countRef.current, savedDumplingClicks(storageKey));
        setClickCount(countRef.current);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [storageKey]);
  const body = useRef<SVGGElement>(null);
  const motion = useRef<Animation | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const bytes = useRef<Partial<Record<DumplingSound, Promise<ArrayBuffer | null>>>>({});
  const decoded = useRef<Partial<Record<DumplingSound, Promise<AudioBuffer | null>>>>({});
  const lastSound = useRef(0);
  const loadBytes = (choice: DumplingSound) =>
    bytes.current[choice] ??
    (bytes.current[choice] = fetch(dumplingSoundUrls[choice])
      .then((r) => {
        if (!r.ok) throw Error('Sound unavailable');
        return r.arrayBuffer();
      })
      .catch(() => {
        delete bytes.current[choice];
        return null;
      }));
  useEffect(() => {
    void loadBytes('squish');
    void loadBytes('fart');
    void loadBytes('squeak');
    return () => {
      motion.current?.cancel();
      const ctx = audio.current;
      audio.current = null;
      decoded.current = {};
      if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
    };
  }, []);
  function squish() {
    const next = Math.max(countRef.current, savedDumplingClicks(storageKey)) + 1;
    countRef.current = next;
    setClickCount(next);
    try {
      localStorage.setItem(storageKey, String(next));
    } catch {
      /* Keep counting in memory when storage is unavailable. */
    }
    const el = body.current;
    if (el && typeof el.animate === 'function') {
      motion.current?.cancel();
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      motion.current = el.animate(
        reduced
          ? [{ transform: 'scale(1)' }, { transform: 'scale(1.06,.90)' }, { transform: 'scale(1)' }]
          : [
              { transform: 'scale(1,1)', offset: 0 },
              { transform: 'scale(1.27,.61) rotate(-4deg)', offset: 0.22 },
              { transform: 'scale(.91,1.15) rotate(3deg)', offset: 0.48 },
              { transform: 'scale(1.08,.92) rotate(-2deg)', offset: 0.65 },
              { transform: 'scale(.98,1.03)', offset: 0.84 },
              { transform: 'scale(1,1)', offset: 1 },
            ],
        { duration: reduced ? 180 : 580, easing: 'ease-out' },
      );
    }
    const level = buttonGain(volume);
    if (level === 0 || (lastSound.current && performance.now() - lastSound.current < 90)) return;
    lastSound.current = performance.now();
    try {
      const Ctor =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = audio.current ?? (audio.current = new Ctor());
      const ready = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
      const started = performance.now();
      const choice = chosenSound.current;
      const samplePromise =
        decoded.current[choice] ??
        (decoded.current[choice] = loadBytes(choice)
          .then((data) => (data ? ctx.decodeAudioData(data.slice(0)) : null))
          .catch(() => null)
          .then((sample) => {
            if (!sample && audio.current === ctx) delete decoded.current[choice];
            return sample;
          }));
      void Promise.all([ready, samplePromise])
        .then(([, sample]) => {
          if (
            !sample ||
            chosenSound.current !== choice ||
            audio.current !== ctx ||
            ctx.state !== 'running' ||
            performance.now() - started > 400
          )
            return;
          const source = ctx.createBufferSource(),
            gain = ctx.createGain();
          source.buffer = sample;
          gain.gain.value = level;
          source.connect(gain);
          gain.connect(ctx.destination);
          source.onended = () => {
            source.disconnect();
            gain.disconnect();
          };
          source.start();
        })
        .catch(() => {});
    } catch {
      /* The visual toy still works if the browser blocks audio. */
    }
  }
  return (
    <div style={{ display: 'grid', placeItems: 'center', padding: '12px 0' }}>
      <style>{`.pip-rainbow-dumpling.pip-rainbow-dumpling{display:block;width:min(100%,300px);padding:0;background:transparent!important;border:0!important;box-shadow:none!important;translate:none!important;scale:none!important;transform:none!important;touch-action:manipulation;user-select:none;-webkit-tap-highlight-color:transparent}.pip-rainbow-dumpling.pip-rainbow-dumpling::after{display:none!important}.pip-rainbow-dumpling svg{display:block;width:100%;height:auto;overflow:visible;pointer-events:none}`}</style>
      <button
        type="button"
        className="pip-rainbow-dumpling"
        data-silent-click
        aria-label="Squish the rainbow dumpling"
        onPointerDown={(e) => {
          if (e.isPrimary && e.button === 0) squish();
        }}
        onClick={(e) => {
          if (e.detail === 0) squish();
        }}
      >
        <svg viewBox="0 0 300 240" aria-hidden="true">
          <defs>
            <linearGradient id="pip-dumpling-rainbow" x1="0%" y1="15%" x2="100%" y2="85%">
              <stop offset="0%" stopColor="#ff77a7" />
              <stop offset="19%" stopColor="#ffad87" />
              <stop offset="35%" stopColor="#ffe88a" />
              <stop offset="51%" stopColor="#a9ebad" />
              <stop offset="68%" stopColor="#87dcf8" />
              <stop offset="85%" stopColor="#b7a2ff" />
              <stop offset="100%" stopColor="#f2a0e6" />
            </linearGradient>
            <radialGradient id="pip-dumpling-glaze" cx="33%" cy="22%" r="85%">
              <stop offset="0%" stopColor="white" stopOpacity=".62" />
              <stop offset="55%" stopColor="white" stopOpacity=".05" />
              <stop offset="100%" stopColor="#65438e" stopOpacity=".22" />
            </radialGradient>
            <radialGradient id="pip-dumpling-shadow">
              <stop offset="0%" stopColor="#48305e" stopOpacity=".26" />
              <stop offset="100%" stopColor="#48305e" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse cx="150" cy="210" rx="116" ry="17" fill="url(#pip-dumpling-shadow)" />
          <g ref={body} style={{ transformBox: 'fill-box', transformOrigin: 'center bottom' }}>
            <path
              d="M150 24 C134 37 112 33 91 50 C75 49 64 64 53 80 C27 103 20 134 30 159 C42 193 88 207 150 207 C212 207 258 193 270 159 C280 134 273 103 247 80 C236 64 225 49 209 50 C188 33 166 37 150 24Z"
              fill="url(#pip-dumpling-rainbow)"
              stroke="#8e72b0"
              strokeOpacity=".42"
              strokeWidth="2"
            />
            <path
              d="M150 24 C134 37 112 33 91 50 C75 49 64 64 53 80 C27 103 20 134 30 159 C42 193 88 207 150 207 C212 207 258 193 270 159 C280 134 273 103 247 80 C236 64 225 49 209 50 C188 33 166 37 150 24Z"
              fill="url(#pip-dumpling-glaze)"
            />
            <g
              fill="none"
              stroke="#76608d"
              strokeOpacity=".25"
              strokeWidth="3"
              strokeLinecap="round"
            >
              <path d="M150 30Q126 46 117 72" />
              <path d="M150 30Q148 49 154 67" />
              <path d="M150 30Q179 46 188 73" />
              <path d="M99 47Q80 59 74 82" />
              <path d="M205 47Q226 59 232 82" />
            </g>
            <path
              d="M54 110Q64 88 83 78"
              stroke="white"
              strokeOpacity=".65"
              strokeWidth="7"
              strokeLinecap="round"
              fill="none"
            />
            <ellipse cx="111" cy="129" rx="9" ry="13" fill="#3b294c" />
            <ellipse cx="189" cy="129" rx="9" ry="13" fill="#3b294c" />
            <circle cx="108" cy="125" r="3" fill="white" />
            <circle cx="186" cy="125" r="3" fill="white" />
            <ellipse cx="91" cy="149" rx="14" ry="7" fill="#ff79a8" opacity=".65" />
            <ellipse cx="209" cy="149" rx="14" ry="7" fill="#ff79a8" opacity=".65" />
            <path
              d="M139 148 Q150 162 161 148"
              stroke="#3b294c"
              strokeWidth="3.6"
              strokeLinecap="round"
              fill="none"
            />
          </g>
        </svg>
      </button>
      <p
        style={{
          margin: '0',
          fontSize: 'calc(20px * var(--text-all) * var(--pip-text-dashboard) * var(--pip-text-screen) * var(--text-games))', // TEXT SIZE: Dumpling game click counter
          fontWeight: 800,
          textAlign: 'center',
          color: 'var(--pip-primary,#8250b8)',
        }}
      >
        Clicks: {clickCount.toLocaleString()}
      </p>
      <div className="dumpling-sound-controls">
        {soundsOpen && (
          <div
            role="group"
            aria-label="Dumpling sounds"
            id="pip-dumpling-sounds"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              maxWidth: '100%',
              gap: 10,
              padding: 12,
              borderRadius: 18,
              background: 'var(--pip-bg,#faf3ff)',
              boxShadow: '0 4px 20px #0003',
              border: '1px solid var(--pip-primary,#8250b8)',
            }}
          >
            {(['squish', 'fart', 'squeak'] as const).map((choice) => (
              <AnimatedButton
                key={choice}
                type="button"
                aria-pressed={sound === choice}
                onClick={() => chooseSound(choice)}
              >
                {(sound === choice ? '✓ ' : '') +
                  (choice === 'squish'
                    ? '🫧 Squish'
                    : choice === 'fart'
                      ? '💨 Fart'
                      : '🧸 Squeaky Toy')}
              </AnimatedButton>
            ))}
          </div>
        )}
        <AnimatedButton
          type="button"
          aria-expanded={soundsOpen}
          aria-controls={soundsOpen ? 'pip-dumpling-sounds' : undefined}
          onClick={() => setSoundsOpen((open) => !open)}
        >
          🔊 Sounds
        </AnimatedButton>
      </div>
    </div>
  );
}

function ButtonVolumeSettings({
  profile,
  busy,
  onSave,
  live = false,
}: {
  profile: VoicePreferences;
  busy: boolean;
  onSave: (volume: number) => Promise<boolean>;
  live?: boolean;
}) {
  const saved = profile.button_volume ?? 50;
  const [value, setValue] = useState(saved),
    [message, setMessage] = useState('');
  useEffect(() => {
    setValue(saved);
  }, [saved]);
  useEffect(() => {
    if (live) setButtonVolume(value);
    return () => {
      if (live) setButtonVolume(saved);
    };
  }, [value, saved, live]);
  return (
    <section className="voice-settings">
      <h2>Sound volume</h2>
      <p>For button clicks and chore celebrations. 0% is silent.</p>
      <form
        className="item-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setMessage('');
          if (await onSave(value)) setMessage('Volume saved.');
        }}
      >
        <label>
          Volume <strong>{value}%</strong>
          <input
            aria-label="Sound volume"
            type="range"
            min="0"
            max="100"
            step="1"
            value={value}
            disabled={busy}
            onChange={(e) => {
              setValue(Number(e.target.value));
              setMessage('');
            }}
          />
        </label>
        <div className="form-actions">
          <button
            type="button"
            data-silent-click
            className="speak-button"
            disabled={value === 0}
            onClick={() => previewButtonSound(value)}
          >
            Test sound
          </button>
          <button
            type="button"
            className="speak-button"
            onClick={() => {
              setValue(50);
              setMessage('');
            }}
          >
            Reset to 50%
          </button>
        </div>
        <AnimatedButton className="add-item" disabled={busy}>
          Save volume
        </AnimatedButton>
        {message && <p role="status">{message}</p>}
      </form>
    </section>
  );
}
function VoiceSettings() {
  return (
    <section className="voice-settings">
      <h2>Pip’s voice</h2>
      <p>One consistent voice on every device.</p>
      <div className="form-actions">
        <SpeakButton
          label="Preview voice"
          text="Hi! I am Pip. Great job! You earned five stars. Let us brush our teeth and get ready for the day."
        />
        <button type="button" className="speak-button" onClick={stopSpeaking}>
          Stop
        </button>
      </div>
    </section>
  );
}
function PiggyBank() {
  return (
    <svg
      width="1.25em"
      height="1.25em"
      viewBox="0 0 32 32"
      aria-hidden="true"
      className="piggy-bank-icon"
    >
      <path
        d="M25 12c3-1 5 1 4 3-.7 1.4-2.2 1.3-3 .6"
        fill="none"
        stroke="#db2777"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M9 9 7 5c4-.4 6 1.7 7 3"
        fill="#f9a8d4"
        stroke="#be185d"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M26 15c0 4.1-2.1 7.2-5.4 8.6L20 27h-4l-.6-2.2h-4L11 27H7l-.7-4.8C4.9 21.2 4 19.6 4 18H1.8v-6H6c2-3 5.1-4.6 9.4-4.6C21.5 7.4 26 10.5 26 15Z"
        fill="#f9a8d4"
        stroke="#be185d"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="8.3" cy="13.1" r="1.1" fill="#831843" />
      <path d="M13 10h7" stroke="#9d174d" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="16.5" cy="4.5" r="3.5" fill="#facc15" stroke="#a16207" strokeWidth="1.1" />
      <path d="M16.5 2.8v3.4" stroke="#a16207" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}
// Choose legible lettering against the user-selected card color.
// Fit actual rendered text to a reserved area without changing card dimensions.
function FittedChoreText({
  text,
  className,
  as = 'span',
  min = 9, // TEXT SIZE: Auto-fit chore text minimum size in pixels
}: {
  text: string;
  className: string;
  as?: 'span' | 'strong' | 'small';
  min?: number;
}) {
  const outer = useRef<HTMLElement | null>(null),
    inner = useRef<HTMLSpanElement>(null);
  const Tag = as;
  useLayoutEffect(() => {
    const box = outer.current,
      content = inner.current;
    if (!box || !content) return;
    const fit = () => {
      const width = box.clientWidth,
        height = box.clientHeight;
      if (!width || !height) return;
      const style = getComputedStyle(box),
        max = parseFloat(style.fontSize) || 20; // TEXT SIZE: Auto-fit chore text fallback maximum in pixels
      const readScale = (name: string, fallback = 1) => {
        const value = parseFloat(style.getPropertyValue(name));
        return Number.isFinite(value) && value > 0 ? value : fallback;
      };
      const fitGroup = className.includes('chore-reward-') ? '--text-chore-points' : '--text-chores';
      const minimumSize = (min === 9 ? readScale('--text-chore-minimum', 9) : min) *
        readScale('--text-all') * readScale('--pip-text-dashboard') *
        readScale('--pip-text-screen') * readScale(fitGroup);
      const availableWidth =
        width - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0');
      const availableHeight =
        height - parseFloat(style.paddingTop || '0') - parseFloat(style.paddingBottom || '0');
      // Start at the largest intended size for this particular field.
      // Measure actual wrapped text, not character count or a shared font size.
      const fits = (size: number) => {
        content.style.fontSize = size + 'px'; // TEXT SIZE: Auto-fit chore text measurement (dynamic)
        return (
          content.scrollHeight <= availableHeight + 0.5 &&
          content.scrollWidth <= availableWidth + 0.5
        );
      };
      const ceiling = Math.floor(max);
      if (fits(ceiling)) return;
      let low = Math.min(Math.max(1, Math.round(minimumSize)), ceiling),
        high = ceiling;
      // Search in whole pixels so short titles stay big while only longer ones shrink.
      while (low < high) {
        const size = Math.ceil((low + high) / 2);
        if (fits(size)) low = size;
        else high = size - 1;
      }
      content.style.fontSize = low + 'px'; // TEXT SIZE: Auto-fit chore text final fitted size (dynamic)
    };
    fit();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    observer?.observe(box);
    window.addEventListener('resize', fit);
    let disposed = false;
    document.fonts?.ready.then(() => {
      if (!disposed) fit();
    });
    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [text, min, className]);
  return (
    <Tag
      ref={(node) => {
        outer.current = node;
      }}
      className={className + ' chore-fitted-text'}
      title={text}
    >
      <span ref={inner}>{starText(text)}</span>
    </Tag>
  );
}
function ChoreReward({
  points,
  currency,
  completed = false,
  cost = false,
}: {
  points: number;
  currency?: Currency;
  completed?: boolean;
  cost?: boolean;
}) {
  const stars = isStarCurrency(currency);
  const number = (points / 10 ** (currency?.minor_units || 0)).toLocaleString(undefined, {
    minimumFractionDigits: currency?.minor_units || 0,
    maximumFractionDigits: currency?.minor_units || 0,
  });
  // Chores worth 1-5 stars draw each star so a child can count them; reward costs show one star and the number.
  const whole = points / 10 ** (currency?.minor_units || 0);
  const countable = !cost && stars && Number.isInteger(whole) && whole >= 1 && whole <= 5;
  return (
    <span
      className="chore-reward-box"
      role="img"
      aria-label={
        (cost ? 'Costs ' : completed ? 'Completed chore reward: ' : 'Earn ') +
        format(points, currency)
      }
    >
      {stars ? (
        Array.from({ length: countable ? whole : 1 }, (_, i) => (
          <img key={i} className="chore-reward-star" src={pipIconUrl('star')} alt="" />
        ))
      ) : (
        <FittedChoreText className="chore-reward-symbol" text={currencyLabel(currency)} />
      )}
      {!countable && <FittedChoreText className="chore-reward-amount" text={(cost ? '' : '+') + number} />}
    </span>
  );
}
// Purple empty box until the chore is marked complete, then green with a check.
// One dot per allowed repeat, filled as they are done, so non-readers can follow along.
function BonusDots({ done, limit }: { done: number; limit: number }) {
  return (
    <span className="bonus-dots" role="img" aria-label={`${done} of ${limit} done`}>
      {Array.from({ length: limit }, (_, i) => (
        <i key={i} className={i < done ? 'is-filled' : undefined} />
      ))}
    </span>
  );
}
function ChoreDoneButton({
  done,
  label,
  disabled,
  onClick,
}: {
  done: boolean;
  label?: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={'chore-done-button' + (done ? ' is-done' : '')}
      disabled={done || disabled}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {done ? <path d="m4 13 5 5L20 6" /> : <rect x="4" y="4" width="16" height="16" rx="4" />}
      </svg>
      {label || (done ? 'Done!' : 'Done')}
    </button>
  );
}
function bounceProfileEmoji(container: HTMLElement) {
  const emoji = container.querySelector<HTMLElement>('[data-profile-emoji-motion]');
  if (
    !emoji ||
    typeof emoji.animate !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return;
  emoji.getAnimations().forEach((animation) => animation.cancel());
  emoji.animate(
    [
      { transform: 'translateY(0) scale(1) rotate(0deg)', offset: 0 },
      { transform: 'translateY(3px) scale(1.17,.82) rotate(-5deg)', offset: 0.16 },
      { transform: 'translateY(-13px) scale(.94,1.12) rotate(13deg)', offset: 0.39 },
      { transform: 'translateY(-4px) scale(1.04) rotate(-12deg)', offset: 0.62 },
      { transform: 'translateY(0) scale(1.09,.94) rotate(5deg)', offset: 0.79 },
      { transform: 'translateY(0) scale(1) rotate(0deg)', offset: 1 },
    ],
    { duration: 640, easing: 'ease-in-out' },
  );
}
function Art({ emoji, className = '' }: { emoji: string; className?: string }) {
  const profile = className === 'hero-avatar' || className === 'profile-art';
  const nav = className === 'nav-art';
  if (!profile && !nav)
    return (
      <span className={className}>
        <PipIcon value={emoji} />
      </span>
    );
  const icon = (
    <span
      data-profile-emoji-motion
      style={{ display: 'inline-block', transformOrigin: 'center bottom' }}
    >
      {emoji}
    </span>
  );
  if (nav) return <span className={className}>{icon}</span>;
  return (
    <span
      className={className}
      role="button"
      tabIndex={0}
      aria-label={'Animate profile emoji ' + emoji}
      style={{ cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none' }}
      onClick={(e) => bounceProfileEmoji(e.currentTarget)}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
    >
      {icon}
    </span>
  );
}
function PicturePicker({
  value,
  onChange,
  length = 3,
  showPictures = false,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  length?: 3 | 6;
  showPictures?: boolean;
}) {
  return (
    <div className="picture-picker">
      <p>
        Tap {length === 3 ? 'three' : 'six'} pictures in order.{' '}
        <SpeakButton
          compact
          label="Read picture instructions"
          text={'Tap ' + (length === 3 ? 'three' : 'six') + ' pictures in order.'}
        />
      </p>
      <div
        className="picture-slots"
        aria-label={value.length + ' of ' + length + ' pictures selected'}
      >
        {Array.from({ length }, (_, i) => (
          <span className={value[i] ? 'filled' : ''} key={i}>
            {value[i] ? (showPictures ? value[i] : '✓') : i + 1}
          </span>
        ))}
      </div>
      <div className="emoji-grid">
        {pictures.map((p) => (
          <button
            type="button"
            key={p}
            aria-label={'Choose ' + p}
            disabled={value.length >= length}
            onClick={() => onChange([...value, p])}
          >
            {p}
          </button>
        ))}
      </div>
      <div className="form-actions">
        <button type="button" disabled={!value.length} onClick={() => onChange(value.slice(0, -1))}>
          Undo
        </button>
        <button type="button" disabled={!value.length} onClick={() => onChange([])}>
          Clear
        </button>
      </div>
    </div>
  );
}
function rememberedChildCode() {
  try {
    return localStorage.getItem('pip.childLoginCode') || '';
  } catch {
    return '';
  }
}
function rememberChildCode(code: string) {
  try {
    if (code) localStorage.setItem('pip.childLoginCode', code);
    else localStorage.removeItem('pip.childLoginCode');
  } catch {}
}
function Recovery({ resetToken, onClose }: { resetToken: string | null; onClose: () => void }) {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [confirm, setConfirm] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    if (resetToken && password !== confirm) {
      setError('Passwords must match.');
      return;
    }
    setBusy(true);
    try {
      if (resetToken) {
        await request('/reset-password', { token: resetToken, password });
        setPassword('');
        setConfirm('');
        setNotice('Password changed. Sign in with your new password.');
      } else {
        const result = await request<{ message: string }>('/forgot-password', { email });
        setNotice(result.message);
      }
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="pip-shell login-shell">
      <header className="pip-header">
        <PipLogo />
      </header>
      <section className="panel">
        <h2>{resetToken ? 'Choose a new password' : 'Forgot your password?'}</h2>
        <p>
          {resetToken
            ? 'Enter a new parent password.'
            : 'Enter your parent account email to request a reset link.'}
        </p>
        {!notice && (
          <form className="item-form" onSubmit={submit}>
            {resetToken ? (
              <>
                <label>
                  New password
                  <input
                    type="password"
                    required
                    minLength={12}
                    maxLength={256}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <label>
                  Confirm password
                  <input
                    type="password"
                    required
                    minLength={12}
                    maxLength={256}
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <label>
                Email
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
            )}
            {error && (
              <p className="pip-error" role="alert">
                {error}
              </p>
            )}
            <AnimatedButton className="complete-btn" disabled={busy}>
              {busy ? 'Please wait…' : resetToken ? 'Reset password' : 'Send reset link'}
            </AnimatedButton>
          </form>
        )}
        {notice && (
          <p className="pip-notice" role="status">
            {notice}
          </p>
        )}
        <button className="text-action" onClick={onClose}>
          Back to sign in
        </button>
      </section>
    </main>
  );
}
function ChildSetup({ onLogin, onClose }: { onLogin: () => Promise<void>; onClose: () => void }) {
  const [code, setCode] = useState(''),
    [sequence, setSequence] = useState<string[]>([]),
    [confirmation, setConfirmation] = useState<string[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (sequence.join('|') !== confirmation.join('|')) {
      setError('Choose the same three pictures again.');
      return;
    }
    setBusy(true);
    try {
      const data = await request<{ login: string }>('/child-setup', { code, pictures: sequence });
      rememberChildCode(data.login);
      await onLogin();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="pip-shell login-shell">
      <header className="pip-header">
        <PipLogo />
      </header>
      <section className="panel">
        <h2>Choose your picture password!</h2>
        <SpeakButton text="Ask a grown-up for your code. Pick three pictures, then pick them again." />
        <form className="item-form" onSubmit={submit}>
          <label>
            One-time setup code from your parent
            <input
              required
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          <PicturePicker value={sequence} onChange={setSequence} showPictures />
          <strong>Choose the same pictures again</strong>
          <PicturePicker value={confirmation} onChange={setConfirmation} showPictures />
          {error && (
            <p className="pip-error" role="alert">
              {error}
            </p>
          )}
          <AnimatedButton
            className="complete-btn"
            disabled={busy || sequence.length !== 3 || confirmation.length !== 3}
          >
            {busy ? 'Saving…' : 'Start using Pip!'}
          </AnimatedButton>
        </form>
        <button className="text-action" onClick={onClose}>
          Back to sign in
        </button>
      </section>
    </main>
  );
}
function ChildAccess({
  child,
  onRefresh,
  busy,
}: {
  child: Child;
  onRefresh: () => void;
  busy: boolean;
}) {
  const [code, setCode] = useState(''),
    [show, setShow] = useState(false),
    [parentPassword, setParentPassword] = useState(''),
    [revealed, setRevealed] = useState<string[]>([]),
    [error, setError] = useState(''),
    [working, setWorking] = useState(false);
  useEffect(() => {
    if (!revealed.length) return;
    const timer = window.setTimeout(() => {
      setRevealed([]);
      setShow(false);
    }, 30000);
    return () => window.clearTimeout(timer);
  }, [revealed]);
  async function generate() {
    if (
      !child.setup_pending &&
      !confirm('Let this child choose a new password? Their previous login will stop working.')
    )
      return;
    setWorking(true);
    setError('');
    setRevealed([]);
    setShow(false);
    setParentPassword('');
    try {
      const result = await request<{ code: string }>('/children/setup-code', { childId: child.id });
      setCode(result.code);
      onRefresh();
    } catch (e) {
      setError(msg(e));
    } finally {
      setWorking(false);
    }
  }
  async function reveal(e: FormEvent) {
    e.preventDefault();
    setWorking(true);
    setError('');
    try {
      const result = await request<{ pictures: string[] }>('/children/reveal-picture', {
        childId: child.id,
        parentPassword,
      });
      setRevealed(result.pictures);
    } catch (e) {
      setError(msg(e));
    } finally {
      setParentPassword('');
      setWorking(false);
    }
  }
  return (
    <div className="child-access">
      <p>
        {child.setup_pending
          ? 'Waiting for child to choose a password.'
          : 'Picture password is set.'}
      </p>
      <AnimatedButton
        className="add-item"
        disabled={busy || working}
        onClick={() => void generate()}
      >
        {child.setup_pending ? 'Generate setup code' : 'Let child choose a new password'}
      </AnimatedButton>
      {code && child.setup_pending && (
        <div className="panel">
          <p>
            On the child’s tablet, select Child → Set up my account. Enter this one-time code
            (expires in 24 hours):
          </p>
          <strong className="login-code" style={{ userSelect: 'all' }}>
            {code}
          </strong>
        </div>
      )}
      {!child.setup_pending && (
        <>
          <button
            className="text-action"
            disabled={busy || working}
            onClick={() => {
              setShow(!show);
              setRevealed([]);
              setParentPassword('');
              setError('');
            }}
          >
            {show ? 'Hide picture password' : 'Show picture password'}
          </button>
          {show &&
            (!revealed.length ? (
              <form className="item-form" onSubmit={reveal}>
                <label>
                  Confirm your parent password
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={parentPassword}
                    onChange={(e) => setParentPassword(e.target.value)}
                  />
                </label>
                <AnimatedButton className="add-item" disabled={working}>
                  Reveal pictures
                </AnimatedButton>
              </form>
            ) : (
              <div className="picture-slots" aria-label="Child picture password">
                {revealed.map((p, i) => (
                  <span key={i} style={{ fontSize: 'calc(30px * var(--text-all) * var(--pip-text-dashboard) * var(--pip-text-screen) * var(--text-icons))', /* TEXT SIZE: Revealed child picture password emoji */ width: 42 }}>
                    {p}
                  </span>
                ))}
              </div>
            ))}
        </>
      )}
      {error && (
        <p className="pip-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
function Login({
  onLogin,
  onForgot,
  onBack,
}: {
  onLogin: () => Promise<void>;
  onForgot: () => void;
  /** Set on a shared tablet, where this is the grown-up screen. */
  onBack?: () => void;
}) {
  const [setup, setSetup] = useState(false);
  const [mode, setMode] = useState<'parent' | 'child' | 'register'>(() =>
    !onBack && rememberedChildCode() ? 'child' : 'parent',
  );
  const [pictureLength, setPictureLength] = useState<3 | 6>(3),
    [remember, setRemember] = useState(() => !!rememberedChildCode());
  const [login, setLogin] = useState(() => rememberedChildCode()),
    [password, setPassword] = useState(''),
    [name, setName] = useState(''),
    [family, setFamily] = useState('');
  const [sequence, setSequence] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  function changeMode(m: typeof mode) {
    setMode(m);
    setPassword('');
    setSequence([]);
    setPictureLength(3);
    setLogin(m === 'child' ? rememberedChildCode() : '');
    setError('');
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (mode === 'register') await request('/register', { email: login, password, name, family });
      else {
        await request('/login', { role: mode, login, password, pictures: sequence });
        if (mode === 'child') rememberChildCode(remember ? login.trim().toLowerCase() : '');
      }
      setPassword('');
      setSequence([]);
      await onLogin();
    } catch (e) {
      setError(msg(e));
      setSequence([]);
    } finally {
      setBusy(false);
    }
  }
  if (setup) return <ChildSetup onLogin={onLogin} onClose={() => setSetup(false)} />;
  return (
    <main className="pip-shell login-shell">
      <header className="pip-header">
        <PipLogo />
      </header>
      {onBack && (
        <button type="button" className="text-action" onClick={onBack}>
          ← Who’s playing?
        </button>
      )}
      <section className="hero">
        <h2>Little steps. Big rewards.</h2>
        <p>A place to grow, earn and play.</p>
      </section>
      <section className="panel">
        <div className="mode-buttons">
          <button
            className={mode === 'parent' ? 'chosen' : ''}
            onClick={() => changeMode('parent')}
          >
            Parent
          </button>
          <button className={mode === 'child' ? 'chosen' : ''} onClick={() => changeMode('child')}>
            Child
          </button>
        </div>
        <div className={mode === 'child' ? 'login-title-row' : undefined}>
          <h2>
            {mode === 'register'
              ? 'Create your family'
              : mode === 'child'
                ? 'Picture login'
                : 'Parent login'}
          </h2>
          {mode !== 'parent' && (
            <SpeakButton
              text={
                mode === 'child'
                  ? 'Type your code, tap your pictures, then tap sign in.'
                  : 'Create your family. Enter your name, family name, email and password.'
              }
            />
          )}
        </div>
        <form className="item-form" onSubmit={submit}>
          {mode === 'register' && (
            <>
              <label>
                Your name
                <input
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Family name
                <input
                  required
                  maxLength={80}
                  value={family}
                  onChange={(e) => setFamily(e.target.value)}
                />
              </label>
            </>
          )}
          <label>
            {mode === 'child' ? 'Your login code' : 'Email'}
            <input
              type={mode === 'child' ? 'text' : 'email'}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              placeholder={mode === 'child' ? 'Ask your parent for your code' : 'you@example.com'}
            />
          </label>
          {mode === 'child' ? (
            <>
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => {
                    setRemember(e.target.checked);
                    if (!e.target.checked) rememberChildCode('');
                  }}
                />{' '}
                Remember my login code on this device
              </label>
              <PicturePicker value={sequence} onChange={setSequence} length={pictureLength} />
              <button
                type="button"
                className="text-action"
                onClick={() => {
                  setPictureLength(pictureLength === 3 ? 6 : 3);
                  setSequence([]);
                  setError('');
                }}
              >
                {pictureLength === 3
                  ? 'My old password has six pictures'
                  : 'Use three pictures instead'}
              </button>
            </>
          ) : (
            <label>
              Password
              <input
                type="password"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                required
                minLength={mode === 'register' ? 12 : undefined}
                maxLength={256}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 12 characters' : ''}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="pip-error">
              {error}
            </p>
          )}
          <AnimatedButton
            className="complete-btn"
            disabled={busy || (mode === 'child' && sequence.length !== pictureLength)}
          >
            {busy ? 'Please wait…' : mode === 'register' ? 'Create family' : 'Sign in'}
          </AnimatedButton>
        </form>
        {mode === 'child' && (
          <button className="text-action" onClick={() => setSetup(true)}>
            Set up my account
          </button>
        )}
        {mode === 'parent' && (
          <button className="text-action" onClick={onForgot}>
            Forgot password?
          </button>
        )}
        {mode !== 'child' && (
          <button
            className="text-action"
            onClick={() => changeMode(mode === 'register' ? 'parent' : 'register')}
          >
            {mode === 'register'
              ? 'Already have an account? Sign in'
              : 'New to Pip? Create a family'}
          </button>
        )}
      </section>
    </main>
  );
}

export default function App() {
  const [resetToken, setResetToken] = useState<string | null>(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('reset'),
  );
  const [forgot, setForgot] = useState(false);
  useEffect(() => {
    if (window.location.hash.startsWith('#reset='))
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);

  const [user, setUser] = useState<Profile | null>(null),
    [checking, setChecking] = useState(true),
    [startupError, setStartupError] = useState('');
  const [data, setData] = useState<Dashboard | null>(null),
    [page, setPage] = useState<Page>('Home'),
    [selectedChild, setSelectedChild] = useState('');
  const [switchChildId, setSwitchChildId] = useState('');
  const [previewChildId, setPreviewChildId] = useState('');
  const previewing = user?.role === 'parent' && !!previewChildId;
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('display');
  useEffect(() => {
    setSettingsTab('display');
  }, [user?.id]);
  const [choreView, setChoreView] = useState<'cards' | 'daily'>('cards');
  const [familyCompleters, setFamilyCompleters] = useState<Record<string, string>>({});
  const [profileChildFilter, setProfileChildFilter] = useState('all');
  const [resetChildId, setResetChildId] = useState<string | null>(null);
  useEffect(() => {
    setProfileChildFilter('all');
    setResetChildId(null);
  }, [user?.id]);
  const [hoveredBalance, setHoveredBalance] = useState<string | null>(null);
  useEffect(() => {
    setHoveredBalance(null);
  }, [page, user?.id]);
  useEffect(() => {
    setChoreView('cards');
  }, [user?.id]);
  const [approvalFilter, setApprovalFilter] = useState('all');
  useEffect(() => {
    setApprovalFilter('all');
  }, [user?.id]);
  const [revision, setRevision] = useState(0),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [heldCards, setHeldCards] = useState<Set<string>>(() => new Set());
  const [flippedCards, setFlippedCards] = useState<Set<string>>(() => new Set()),
    [adding, setAdding] = useState<ItemKind | 'bonus' | null>(null);
  const [bonusOpen, setBonusOpen] = useState(false);
  const [songChore, setSongChore] = useState<Item | null>(null);
  const [songPlaying, setSongPlaying] = useState(false);
  const [sharedKids, setSharedKids] = useState<TabletKid[] | null>(tabletKids);
  const [grownUp, setGrownUp] = useState(false);
  function updateSharedKids(kids: TabletKid[] | null) {
    saveTabletKids(kids);
    setSharedKids(kids);
  }
  const [editingChore, setEditingChore] = useState<Item | null>(null);
  const [editingReward, setEditingReward] = useState<Item | null>(null);
  const [pastOpen, setPastOpen] = useState(false);
  const [manageFilter, setManageFilter] = useState('all');
  const [balanceHistoryOpen, setBalanceHistoryOpen] = useState(false);
  // Shows the green button and the bar going up, turns the card over, then drops it to Done.
  // The timers start when fresh data arrives, so a slow connection can't skip the animation.
  const finishing = useRef(new Set<string>());
  function holdCard(key: string, on: boolean) {
    setHeldCards((old) => {
      const next = new Set(old);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }
  function finishCard(key: string) {
    finishing.current.add(key);
    holdCard(key, true);
  }
  useEffect(() => {
    finishing.current.forEach((key) => {
      window.setTimeout(() => setCardFlipped(key, false), 2200);
      window.setTimeout(() => holdCard(key, false), 3300);
    });
    finishing.current.clear();
  }, [data]);
  function setCardFlipped(key: string, flipped: boolean) {
    setFlippedCards((old) => {
      if (old.has(key) === flipped) return old;
      const next = new Set(old);
      if (flipped) next.add(key);
      else next.delete(key);
      return next;
    });
  }
  const [childSoundOpen, setChildSoundOpen] = useState(false);
  const [childMode, setChildMode] = useState<'create' | 'reset' | null>(null),
    [profileName, setProfileName] = useState('');
  const locked = useRef(false);
  const [celebration, setCelebration] = useState<string | null>(null);
  function celebrate() {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      setCelebration(requestKey());
  }
  useEffect(() => {
    setCelebration(null);
  }, [user?.id]);
  const isParent = user?.role === 'parent' && !previewing;
  const interactivePreview =
    previewing && data?.previewCanWrite === true && data.user.id === previewChildId;
  const settingsTabs: { id: SettingsTab; label: string; icon: string }[] = [
    { id: 'display', label: 'Display', icon: '🎨' },
    { id: 'sound', label: 'Sound', icon: '🔊' },
    ...(isParent
      ? [
          { id: 'children' as const, label: 'Children', icon: '👥' },
          { id: 'rewards' as const, label: 'Rewards', icon: 'pip:rewards' },
        ]
      : []),
    { id: 'account', label: 'Account', icon: '🔐' },
  ];
  const activeSettings = settingsTabs.some((t) => t.id === settingsTab) ? settingsTab : 'display';
  const current = data?.user || (previewing ? null : user);
  const onSharedTablet = !!sharedKids && user?.role === 'child';
  const familyTiles = (): TabletKid[] =>
    (data?.children || [])
      .filter((c) => c.login && !c.setup_pending)
      .map((c) => ({
        login: c.login!,
        name: c.display_name,
        emoji: c.emoji || '🌱',
        theme: c.theme || 'lavender',
      }));
  useEffect(() => {
    if (!sharedKids || !isParent || !data) return;
    const next = familyTiles();
    if (JSON.stringify(next) !== JSON.stringify(sharedKids)) updateSharedKids(next);
  }, [data, isParent]);
  const [speakerOverride, setSpeakerOverride] = useState<boolean | null>(null);
  const [prize, setPrize] = useState<Item | null>(null);
  const showSpeakers = !isParent || (speakerOverride ?? current?.show_speaker_buttons ?? true);
  useEffect(() => {
    setSpeakerOverride(null);
  }, [user?.id, current?.show_speaker_buttons]);
  useEffect(() => {
    if (!showSpeakers) stopSpeaking();
  }, [showSpeakers]);
  useEffect(() => {
    setButtonVolume(current?.button_volume ?? 50);
    return () => setButtonVolume(50);
  }, [current?.id, current?.button_volume]);

  const theme = current?.theme || 'lavender';
  const colors = themes[theme as keyof typeof themes] || themes.lavender;
  const child = data?.child;
  const completionSound = data?.family.completion_sound || 'level-up';
  // The family picks the sound; each profile's own volume slider sets how loud it is.
  const playCelebrationSound = (
    audio: Promise<AudioContext | null>,
    sound: CompletionSound = completionSound,
  ) => playPipCompletionSound(audio, sound, current?.button_volume ?? 50);
  const homeChildren = data?.children || [];
  const homeBalances = data?.familyBalances || [];
  const rewardChildren = data?.children || [];
  const profileChildren =
    data?.children.filter((c) => profileChildFilter === 'all' || c.id === profileChildFilter) || [];
  const resetChild = data?.children.find((c) => c.id === resetChildId);
  const currency = data?.currency;
  const isBonus = (c: Item) => !!c.bonus_mode && c.bonus_mode !== 'none';
  const chores = (data?.chores || []).filter((c) => !isBonus(c)),
    goals = data?.goals || [],
    choreLibrary = data?.choreLibrary || [];
  const bonuses = (data?.chores || []).filter(isBonus),
    familyBonuses = (data?.familyAssignments || []).filter(isBonus);
  const personalChores = chores.filter((c) => !c.shared),
    sharedChores = chores.filter((c) => c.shared),
    familyRules = choreLibrary.filter((c) => c.shared && !isBonus(c));
  const personalAssignments = (data?.familyAssignments || []).filter(
    (c) => !c.shared && !isBonus(c),
  );
  const familyAssignments = (data?.familyAssignments || []).filter((c) => c.shared);
  const done = chores.filter((c) => c.status === 'approved' || c.status === 'pending');
  const takenByOther = (c: Item) =>
    !!(
      c.shared &&
      c.completed_by_child_id &&
      c.completed_by_child_id !== (c.child_id || child?.id)
    );
  const familyClaim = (rule: Item) =>
    familyAssignments.find(
      (x) =>
        x.chore_id === rule.id &&
        x.completed_by_child_id &&
        ['pending', 'approved'].includes(x.status || ''),
    );
  const familyState = (rule: Item): ChoreState => {
    const claimed = familyClaim(rule);
    return claimed
      ? choreState(claimed)
      : familyAssignments.some(
            (x) => x.chore_id === rule.id && x.scheduled_today !== false && x.child_id,
          )
        ? 'todo'
        : 'unavailable';
  };
  const isRepeatable = (c: Item) => (c.daily_limit || 1) > 1;
  const canUndo = (c: Item) =>
    !!c.completion_id &&
    c.scheduled_today !== false &&
    (c.status === 'approved' || c.status === 'pending' || !!(isRepeatable(c) && c.times_done)) &&
    (isParent || !takenByOther(c));
  const choreSpeech = (c: Item, cur = currency) =>
    [
      c.name + '.',
      isBonus(c)
        ? c.bonus_ready === false
          ? 'Bonus! Do your other chores first.'
          : 'Bonus!'
        : c.shared
          ? 'Family chore. Whoever does it first earns it!'
          : '',
      'You get ' + format(c.points, cur) + '.',
      isRepeatable(c) && c.times_done !== undefined
        ? `You did ${c.times_done} of ${c.daily_limit}.`
        : '',
      takenByOther(c)
        ? (c.completed_by_name || 'Another child') + ' already did this one.'
        : c.status === 'approved'
          ? 'All done!'
          : c.status === 'pending'
            ? 'Waiting for a grown-up to check.'
            : c.status === 'rejected'
              ? 'Almost! Try again.'
              : '',
    ]
      .filter(Boolean)
      .join(' ');
  const goalSpeech = (g: Item, cur = currency, balance = data?.balance || 0) =>
    g.name +
    '. Costs ' +
    format(g.points, cur) +
    '. ' +
    (g.reward_pending
      ? 'You asked! Waiting for a grown-up.'
      : balance >= g.points
        ? 'Yay! You have enough! Do you want to get it?'
        : 'Keep going!');
  const pageSpeech = () => {
    if (!data) return 'One moment!';
    const sayChores = (items: Item[]) =>
      items.length
        ? items
            .map((c) =>
              choreSpeech(c, data.currencies.find((x) => x.id === c.currency_id) || currency),
            )
            .join(' ')
        : 'No chores yet.';
    if (page === 'Home' && isParent)
      return (
        greeting +
        ', ' +
        (current?.display_name || '') +
        '. ' +
        homeChildren
          .map((c) => {
            const b = homeBalances.find((x) => x.child_id === c.id),
              cur = data.currencies.find((x) => x.id === c.currency_id),
              progress = todayProgress(personalAssignments.filter((a) => a.child_id === c.id));
            return (
              c.display_name +
              `. ${progress.done} of ${progress.total} chores done. Balance ` +
              format(b?.balance || 0, cur) +
              '.'
            );
          })
          .join(' ')
      );
    if (page === 'Home')
      return (
        greeting +
        ', ' +
        (current?.display_name || '') +
        '! You have ' +
        fmt(data.balance) +
        `. You did ${done.length} of ${chores.length} chores.`
      );
    if (page === 'Chores' && isParent && choreView === 'daily')
      return (
        'Daily chores. ' +
        (choreLibrary
          .filter((c) => !isBonus(c) && c.recurrence === 'daily')
          .map((c) => c.name + '.')
          .join(' ') || 'No chores yet.')
      );
    if (page === 'Chores' && isParent) {
      const visible = data.children;
      return (
        'Chores. ' +
        visible
          .map(
            (c) =>
              c.display_name +
              '. Individual chores. ' +
              sayChores(personalAssignments.filter((x) => x.child_id === c.id)),
          )
          .join(' ') +
        ' Family chores. ' +
        sayChores(
          familyRules.map(
            (rule) =>
              familyAssignments.find(
                (x) => x.chore_id === rule.id && x.child_id === x.completed_by_child_id,
              ) ||
              familyAssignments.find((x) => x.chore_id === rule.id) ||
              rule,
          ),
        )
      );
    }
    if (page === 'Chores')
      return personalChores.length || sharedChores.length
        ? 'Your chores! Tap one to hear it.'
        : 'No chores yet.';
    if (page === 'Rewards' && isParent)
      return (
        'Rewards. ' +
        rewardChildren
          .map((c) => {
            const cur = data.currencies.find((x) => x.id === c.currency_id),
              balance = homeBalances.find((x) => x.child_id === c.id)?.balance || 0,
              list = (data.familyGoals || []).filter((g) => g.child_id === c.id);
            return (
              c.display_name +
              '. Available balance ' +
              format(balance, cur) +
              '. ' +
              (list.length
                ? list.map((g) => goalSpeech(g, cur, balance)).join(' ')
                : 'No rewards yet.')
            );
          })
          .join(' ')
      );
    if (page === 'Rewards')
      return (
        'You have ' +
        fmt(data.balance) +
        '. ' +
        (goals.length ? 'Tap a reward to hear it.' : 'No rewards yet.')
      );
    if (page === 'Games') return 'Games. Coming soon!';
    return (
      'This is your page, ' +
      (current?.display_name || '') +
      '. ' +
      (activeSettings === 'display'
        ? 'Change your name, picture and colors.'
        : activeSettings === 'sound'
          ? 'Change your sounds and voice.'
          : activeSettings === 'children'
            ? 'Manage kids and picture passwords.'
            : activeSettings === 'rewards'
              ? 'Manage approvals, balances and money types.'
              : 'Manage your account or sign out.')
    );
  };
  useEffect(() => {
    stopSpeaking();
    setPrize(null);
    return stopSpeaking;
  }, [page, user?.id, previewChildId]);
  useEffect(() => () => clearSpeechCache(), [user?.id, previewChildId]);
  const now = new Date();
  const greeting =
    now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening';
  const fmt = (v: number) => format(v, currency);
  const todayProgress = (items: Item[]) => {
    const due = items.filter((c) => !isBonus(c) && choreState(c) !== 'unavailable');
    return { done: due.filter((c) => choreState(c) === 'completed').length, total: due.length };
  };
  const myToday = todayProgress(personalChores);

  async function checkSession() {
    try {
      setStartupError('');
      // A newly opened child window starts from the parent's existing session.
      const url = new URL(window.location.href);
      const requestedChild = url.searchParams.get('switchChild');
      if (requestedChild) {
        url.searchParams.delete('switchChild');
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        selectAccountContext('');
        pendingChildSwitch = request<{ context: string }>('/switch-child', { childId: requestedChild })
          .then((result) => selectAccountContext(result.context));
      }
      if (pendingChildSwitch) {
        try { await pendingChildSwitch; }
        finally { pendingChildSwitch = null; }
      }
      const s = await request<{ user: Profile | null }>('/session');
      setUser(s.user);
      setPreviewChildId('');
      setData(null);
      setSelectedChild('');
      setPage('Home');
    } catch (e) {
      setStartupError(msg(e));
      throw e;
    } finally {
      setChecking(false);
    }
  }
  useEffect(() => {
    void checkSession().catch(() => {});
  }, []);
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    let running = false;
    async function refresh() {
      if (running || controller.signal.aborted || locked.current) return;
      running = true;
      try {
        const next = await request<Dashboard>(
          '/dashboard' +
            (previewing
              ? '?previewChild=' + encodeURIComponent(previewChildId)
              : selectedChild
                ? '?child=' + encodeURIComponent(selectedChild)
                : ''),
          undefined,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setData(next);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          if ((e as { status?: number }).status === 401) {
            setUser(null);
            setPreviewChildId('');
            setData(null);
          } else if (
            (e as { status?: number }).status === 404 &&
            user?.role === 'parent' &&
            !previewing &&
            selectedChild
          ) {
            setSelectedChild('');
          } else setError(msg(e));
        }
      } finally {
        running = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    const focus = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
    };
  }, [user?.id, selectedChild, revision, previewChildId]);
  useEffect(() => {
    setProfileName(current?.display_name || '');
  }, [current?.id, current?.display_name]);
  async function switchChildAccount(id: string) {
    if (!isParent || !id || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await request<{ context: string }>('/switch-child', { childId: id });
      selectAccountContext(result.context);
      window.location.reload();
    } catch (e) {
      setError(msg(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function openChildWindow(id: string) {
    if (!isParent || !id) return;
    const url = new URL(window.location.href);
    url.searchParams.set('switchChild', id);
    window.open(url.toString(), '_blank', 'noopener');
  }
  async function returnToParentAccount() {
    if (locked.current || !accountContext) return;
    locked.current = true;
    setBusy(true);
    try {
      await request('/logout', {});
      selectAccountContext('');
      window.location.reload();
    } catch (e) {
      setError(msg(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function switchPreview(id: string) {
    if (user?.role !== 'parent' || locked.current) return;
    stopSpeaking();
    setPreviewChildId(id);
    setData(null);
    setPage('Home');
    setChoreView('cards');
    setSettingsTab('display');
    setFlippedCards(new Set());
    setAdding(null);
    setEditingChore(null);
    setEditingReward(null);
    setBalanceHistoryOpen(false);
    setChildMode(null);
    setResetChildId(null);
    setCelebration(null);
    setError('');
    window.scrollTo(0, 0);
  }
  async function mutate(path: string, body: object, success?: string): Promise<boolean> {
    if (previewing && !interactivePreview) {
      setError('Child preview only. No changes were saved.');
      return false;
    }
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await request<{ id?: string }>(
        path,
        body,
        undefined,
        interactivePreview ? previewChildId : undefined,
      );
      if (path === '/children' && result.id) {
        setSelectedChild(result.id);
        setData(null);
      }
      if (path === '/children/delete') {
        const deletedId = (body as { childId?: string }).childId;
        setSelectedChild((old) => (old === deletedId ? '' : old));
      }
      if (success && !isParent) void speak(success);
      return true;
    } catch (e) {
      if ((e as { status?: number }).status === 401) {
        setUser(null);
        setPreviewChildId('');
        setData(null);
      }
      setError(msg(e));
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
      setRevision((x) => x + 1);
    }
  }
  // Shared tablet only: end the kid's turn and go to "Who's playing?".
  async function leaveTablet() {
    if (locked.current) return;
    locked.current = true;
    stopSpeaking();
    try {
      // After "Switch account" a parent is still signed in on this tablet. End that first,
      // without the child's account header, so it can never be what shows next.
      if (accountContext) {
        const response = await fetch('/api/logout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        if (!response.ok) throw new Error('Cannot connect to Pip. Check the server.');
      }
      await request('/logout', {});
      selectAccountContext('');
      window.location.reload();
    } catch (e) {
      locked.current = false;
      setError(msg(e));
    }
  }
  async function logout() {
    if (await mutate('/logout', {})) {
      setUser(null);
      setPreviewChildId('');
      setData(null);
      setPage('Home');
      setSelectedChild('');
      setFlippedCards(new Set());
      setAdding(null);
      setEditingChore(null);
      setEditingReward(null);
      setBalanceHistoryOpen(false);
      setChildMode(null);
    }
  }
  async function deleteChild(kid: Child) {
    if (
      !isParent ||
      busy ||
      !confirm(
        'Delete ' +
          kid.display_name +
          ' from Pip? This removes their account, signs them out, and cancels pending requests. Past reward history will be preserved.',
      )
    )
      return;
    if (await mutate('/children/delete', { childId: kid.id }, kid.display_name + ' was removed.')) {
      setSelectedChild((old) => (old === kid.id ? '' : old));
      setProfileChildFilter((old) => (old === kid.id ? 'all' : old));
      setApprovalFilter((old) => (old === kid.id ? 'all' : old));
      setFlippedCards(new Set());
      setResetChildId(null);
      setChildMode(null);
      setFamilyCompleters((old) =>
        Object.fromEntries(Object.entries(old).filter(([, id]) => id !== kid.id)),
      );
    }
  }
  async function applyAllChildren(path: string, body: object, description: string) {
    if (
      !data?.children.length ||
      !confirm(description + ' for all ' + data.children.length + ' children?')
    )
      return false;
    return mutate(path, { ...body, allChildren: true }, 'Updated all children.');
  }
  async function archive(kind: ItemKind, id: string, targetId = child?.id) {
    if (
      !targetId ||
      !confirm(
        'Remove this ' +
          (kind === 'goal' ? 'reward' : kind) +
          '? Earned rewards and history will be preserved.',
      )
    )
      return;
    await mutate('/items/archive', { kind, id, childId: targetId }, 'Removed.');
  }
  async function undoChore(c: Item, cardKey: string) {
    if (!canUndo(c)) return;
    if (
      !confirm(
        (isRepeatable(c) ? c.latest_status : c.status) === 'approved'
          ? 'Undo this chore and remove its earned rewards?'
          : 'Undo this chore submission?',
      )
    )
      return;
    if (await mutate('/complete/undo', { completionId: c.completion_id }, "Okay, it's back."))
      setCardFlipped(cardKey, false);
  }
  function closePrizeBox() {
    stopSpeaking();
    setPrize(null);
  }
  async function redeem(g: Item) {
    closePrizeBox();
    await mutate('/redeem', { id: g.id, requestKey: requestKey() }, 'You asked for it!');
  }
  async function archiveFamilyChore(id: string) {
    if (
      !confirm(
        'Remove this chore for everyone it is assigned to? Earned stars and history will be preserved.',
      )
    )
      return;
    await mutate('/chores/archive', { id }, 'Chore removed.');
  }
  function openChoreEdit(id: string) {
    if (!isParent || busy) return;
    const rule = choreLibrary.find((c) => c.id === id);
    if (!rule) {
      setError('This chore is no longer available.');
      return;
    }
    setAdding(null);
    setEditingChore(rule);
  }
  function openRewardEdit(reward: Item) {
    if (!isParent || busy) return;
    setAdding(null);
    setEditingReward(reward);
  }
  function editChoreButton(id: string, name: string) {
    return editCardButton(name, () => openChoreEdit(id));
  }
  function editCardButton(name: string, open: () => void) {
    return (
      <button
        type="button"
        className="card-edit"
        aria-haspopup="dialog"
        title={'Edit ' + name}
        aria-label={'Edit ' + name}
        disabled={busy}
        onClick={open}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z" />
        </svg>
      </button>
    );
  }
  function deleteCardButton(label: string, remove: () => void) {
    return (
      <button
        type="button"
        className="card-delete"
        aria-label={label}
        title={label}
        disabled={busy}
        onClick={remove}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" />
        </svg>
      </button>
    );
  }
  function detailCard(
    item: Item,
    key: string,
    kind: 'reward' | 'family chore',
    front: ReactNode,
    details: ReactNode,
    speech: string,
    actions: ReactNode,
    remove?: () => void,
    removeLabel?: string,
    cardState: ChoreState = 'todo',
    edit?: () => void,
  ) {
    const flipped = flippedCards.has(key),
      detailsId = 'card-details-' + key;
    function turn(next: boolean, root: HTMLElement | null) {
      setCardFlipped(key, next);
      if (root)
        requestAnimationFrame(() =>
          root
            .querySelector<HTMLButtonElement>(next ? '.chore-flip-surface' : '.chore-card-toggle')
            ?.focus({ preventScroll: true }),
        );
    }
    return (
      <div
        key={key}
        className={
          'editable-card chore-card-shell illustrated-chore-card chore-state-' +
          cardState +
          (isDoneState(cardState) ? ' is-faded' : '') +
          (kind === 'reward' ? ' illustrated-reward' : '') +
          (flipped ? ' is-flipped' : '')
        }
        style={choreCardStyle(item, cardState)}
        onKeyDown={(ev) => {
          if (ev.key === 'Escape' && flipped) {
            ev.stopPropagation();
            turn(false, ev.currentTarget);
          }
        }}
      >
        <div className="chore-flip-inner">
          <div className="chore-flip-front" inert={flipped} aria-hidden={flipped}>
            <button
              type="button"
              className="task-card chore-card-toggle"
              aria-expanded={flipped}
              aria-controls={detailsId}
              onClick={(ev) =>
                turn(true, ev.currentTarget.closest<HTMLElement>('.chore-card-shell'))
              }
            >
              {front}
            </button>
            <SpeakButton
              className="card-speaker"
              compact
              label={'Read ' + item.name + ' aloud'}
              text={speech}
            />
          </div>
          <div
            className="chore-flip-back"
            id={detailsId}
            role="region"
            aria-label={item.name + ' ' + kind + ' details'}
            inert={!flipped}
            aria-hidden={!flipped}
            onClick={(ev) => {
              if (ev.target instanceof Element && !ev.target.closest('button,.chore-flip-actions'))
                turn(false, ev.currentTarget.closest<HTMLElement>('.chore-card-shell'));
            }}
          >
            <button
              type="button"
              className="chore-flip-surface"
              aria-label={'Flip ' + item.name + ' back'}
              onClick={(ev) =>
                turn(false, ev.currentTarget.closest<HTMLElement>('.chore-card-shell'))
              }
            >
              <span className="chore-flip-top">
                <FittedChoreText as="strong" className="chore-back-title" text={item.name} />
              </span>
              <span className="chore-flip-info">{details}</span>
            </button>
            {isParent && kind === 'family chore' && editChoreButton(item.id, item.name)}
            {edit && editCardButton(item.name, edit)}
            {remove && deleteCardButton(removeLabel || 'Remove ' + item.name, remove)}
            <div className="chore-flip-actions">{actions}</div>
          </div>
        </div>
      </div>
    );
  }
  const isDoneState = (state: ChoreState) =>
    state === 'completed' || (!isParent && state === 'pending');
  const choreKey = (c: Item) => 'chore-' + ((isParent ? c.child_id : child?.id) || 'self') + '-' + c.id;
  const inDone = (c: Item) => !heldCards.has(choreKey(c)) && isDoneState(choreState(c));
  const ruleInDone = (c: Item) => !heldCards.has('family-' + c.id) && isDoneState(familyState(c));
  function familyChoreGrid(rules: Item[] = familyRules) {
    return rules.length ? (
      <div className="task-grid chore-grid">
        {orderedChores(rules, (c) => (heldCards.has('family-' + c.id) ? 'todo' : familyState(c))).map((c) => {
          const rows = familyAssignments.filter((x) => x.chore_id === c.id),
            cur = data?.currencies.find((x) => x.id === c.currency_id),
            cardKey = 'family-' + c.id;
          const claimed = familyClaim(c),
            cardState = familyState(c);
          const claimant =
            claimed && rows.find((x) => x.child_id === claimed.completed_by_child_id);
          const eligible = rows.filter((x) => x.scheduled_today !== false && x.child_id);
          const chosenId = eligible.some((x) => x.child_id === familyCompleters[c.id])
            ? familyCompleters[c.id]
            : eligible.length === 1
              ? eligible[0].child_id || ''
              : '';
          const selectedRow = eligible.find((x) => x.child_id === chosenId);
          const target = claimed ? claimant : selectedRow;
          const status = claimed
            ? (claimed.status === 'pending' ? 'Waiting for approval · ' : 'Completed by ') +
              (claimed.completed_by_name || 'another child')
            : !rows.length
              ? 'No eligible children'
              : !eligible.length
                ? 'Not scheduled today'
                : 'Ready for anyone';
          const options = [
            { value: '', label: 'Choose child' },
            ...(data?.children || [])
              .filter((ch) => eligible.some((x) => x.child_id === ch.id))
              .map((ch) => ({ value: ch.id, label: ch.emoji + ' ' + ch.display_name })),
          ];
          const actions = (
            <>
              {!claimed && eligible.length > 0 && (
                <ThemedSelect
                  label="Who completed this family chore?"
                  value={chosenId}
                  disabled={busy}
                  onChange={(value) => setFamilyCompleters((old) => ({ ...old, [c.id]: value }))}
                  options={options}
                />
              )}
              <ChoreDoneButton
                done={claimed?.status === 'approved' || (claimed?.status === 'pending' && !target)}
                label={claimed?.status === 'pending' && target ? 'Approve' : undefined}
                disabled={busy || !target || target.scheduled_today === false}
                onClick={async () => {
                    if (!target?.child_id) return;
                    const audio = prepareCompletionAudio();
                    if (
                      await mutate(
                        '/complete',
                        { id: target.id, childId: target.child_id },
                        'You did it!',
                      )
                    ) {
                      finishCard(cardKey);
                      celebrate();
                      playCelebrationSound(audio);
                    }
                  }}
              />
              {claimed && canUndo(claimed) && (
                <button
                  type="button"
                  className="speak-button undo-chore"
                  disabled={busy}
                  onClick={() => void undoChore(claimed, cardKey)}
                >
                  Undo completion
                </button>
              )}
            </>
          );
          return detailCard(
            c,
            cardKey,
            'family chore',
            <>
              <Art className="task-icon" emoji={c.icon || '⭐'} />
              <FittedChoreText as="strong" className="chore-front-title" text={c.name} />
              <ChoreReward points={c.points} currency={cur} completed={cardState === 'completed'} />
              <FittedChoreText
                as="small"
                className="chore-front-status"
                text={
                  claimed
                    ? (claimed.status === 'pending' ? '⏳ Waiting' : '✓ Done') +
                      ' · ' +
                      (claimed.completed_by_name || 'another child')
                    : cardState === 'todo'
                      ? ''
                      : status
                }
              />
            </>,
            <>
              <FittedChoreText
                className="point-pill chore-back-amount"
                text={'+' + format(c.points, cur)}
              />
              <FittedChoreText className="chore-flip-status" text={status} />
            </>,
            choreSpeech(claimed || c, cur),
            actions,
            () => void archiveFamilyChore(c.id),
            'Remove ' + c.name + ' for everyone',
            cardState,
          );
        })}
      </div>
    ) : (
      <p className="chore-empty">No family chores yet.</p>
    );
  }
  function individualChoreGroups(visible: Child[], completed = false) {
    const groups = visible
      .map((c) => ({ child: c, all: personalAssignments.filter((a) => a.child_id === c.id) }))
      .map((g) => ({
        ...g,
        assigned: g.all.filter((a) => inDone(a) === completed),
      }))
      .filter((g) => !completed || g.assigned.length > 0);
    return groups.length ? (
      groups.map(({ child: c, all, assigned }) => (
        <div
          className={
            completed ? 'completed-child-group-wrap' : 'pip-motion-anchor chore-group-motion-anchor'
          }
          key={c.id}
        >
          <section className="child-chore-group">
            <h3>
              <span className="chore-child-name">
                <span className="chore-name-depth" aria-hidden="true">
                  {c.display_name}
                </span>
                <span className="chore-name-face">{c.display_name}</span>
                <span className="child-group-avatar" aria-hidden="true">
                  {c.emoji || '🌱'}
                </span>
              </span>
            </h3>
            {assigned.length ? (
              taskGrid(assigned, c)
            ) : (
              <p>
                {all.length
                  ? 'All individual chores completed!'
                  : 'No individual chores assigned yet.'}
              </p>
            )}
          </section>
        </div>
      ))
    ) : completed ? null : (
      <p className="chore-empty">Add a child to assign chores.</p>
    );
  }
  function choreSections(visible: Child[], part: 'main' | 'done' = 'main') {
    const openPersonal = personalChores.filter((c) => !inDone(c)),
      completedPersonal = personalChores.filter((c) => inDone(c));
    const openShared = sharedChores.filter((c) => !inDone(c)),
      completedShared = sharedChores.filter((c) => inDone(c));
    const openRules = familyRules.filter((c) => !ruleInDone(c)),
      completedRules = familyRules.filter((c) => ruleInDone(c));
    const completedIndividualCount = isParent
      ? personalAssignments.filter(
          (c) => visible.some((v) => v.id === c.child_id) && inDone(c),
        ).length
      : completedPersonal.length;
    const completedFamilyCount = isParent ? completedRules.length : completedShared.length;
    const completedCount = completedIndividualCount + completedFamilyCount;
    const DoneBox = isParent ? 'section' : 'details';
    const DoneHeading = isParent ? 'div' : 'summary';
    const doneSection = completedCount > 0 && (
          <div
            className={
              isParent ? 'pip-motion-anchor chore-group-motion-anchor' : 'child-completed-wrap'
            }
          >
            <DoneBox className="task-section completed-chore-section" aria-label="Done">
              <DoneHeading className="completed-chore-heading">
                <h2>
                  <span aria-hidden="true">✓ </span>Done
                </h2>
                <span>{completedCount} done</span>
              </DoneHeading>
              {completedIndividualCount > 0 &&
                (isParent ? (
                  individualChoreGroups(visible, true)
                ) : (
                  <>
                    <h3>Your chores</h3>
                    {taskGrid(completedPersonal)}
                  </>
                ))}
              {completedFamilyCount > 0 && (
                <div className="completed-family-chores">
                  <h3>Family chores</h3>
                  {isParent ? familyChoreGrid(completedRules) : taskGrid(completedShared)}
                </div>
              )}
            </DoneBox>
          </div>
    );
    if (part === 'done') return doneSection;
    return (
      <>
        <section className="task-section personal-chore-section">
          <div className={isParent ? 'chore-page-heading' : 'section-heading'}>
            <h2>
              {isParent
                ? 'All children’s chores'
                : 'Your Chores:'}
            </h2>
            {page === 'Chores' && isParent ? (
              <AnimatedButton
                aria-haspopup="dialog"
                className="add-item"
                disabled={busy}
                onClick={() => setAdding('chore')}
              >
                ＋ Add chore
              </AnimatedButton>
            ) : page === 'Home' ? (
              <button
                onClick={() => {
                  setChoreView('cards');
                  setFlippedCards(new Set());
                  setPage('Chores');
                }}
              >
                View all →
              </button>
            ) : null}
          </div>
          {isParent ? (
            individualChoreGroups(visible)
          ) : openPersonal.length ? (
            taskGrid(openPersonal)
          ) : (
            <p className="chore-empty">
              {completedPersonal.length
                ? 'All your individual chores are completed!'
                : 'No chores assigned yet.'}
            </p>
          )}
        </section>
        <section className="task-section shared-chore-section">
          <h2>Family Chores:</h2>
          {isParent ? (
            openRules.length ? (
              familyChoreGrid(openRules)
            ) : (
              <p className="chore-empty">
                {completedRules.length
                  ? 'All family chores are completed!'
                  : 'No family chores yet.'}
              </p>
            )
          ) : openShared.length ? (
            taskGrid(openShared)
          ) : (
            <p className="chore-empty">
              {completedShared.length
                ? 'All family chores are completed!'
                : 'No family chores yet.'}
            </p>
          )}
        </section>
        {isParent && doneSection}
      </>
    );
  }
  function dailyChoreManager() {
    if (!data || !isParent) return null;
    const today = new Date().toLocaleDateString('en-CA', { timeZone: data.family.timezone });
    // Every regular chore on a schedule, including one-time chores whose day has passed.
    const scheduled = choreLibrary.filter((rule) => !isBonus(rule));
    const isPast = (rule: Item) => rule.recurrence === 'once' && (rule.starts_on || '') < today;
    const assignedTo = (rule: Item) =>
      (data.familyAssignments || []).filter((x) => x.chore_id === rule.id);
    const forEveryone = (rule: Item) =>
      !rule.shared && !!rule.all_children && assignedTo(rule).length >= data.children.length;
    const kidId = data.children.some((c) => c.id === manageFilter) ? manageFilter : undefined;
    const matchesFilter = (rule: Item) =>
      manageFilter === 'family'
        ? !!rule.shared
        : !kidId || (!rule.shared && assignedTo(rule).some((x) => x.child_id === kidId));
    const visible = scheduled.filter(matchesFilter);
    const bonuses = choreLibrary.filter((rule) => isBonus(rule) && matchesFilter(rule));
    const groups = [
      { title: '', rules: visible.filter((r) => r.recurrence === 'daily') },
      { title: 'Certain days', rules: visible.filter((r) => r.recurrence === 'custom' || r.recurrence === 'weekly') },
      { title: 'One time', rules: visible.filter((r) => r.recurrence === 'once' && !isPast(r)) },
      { title: 'Past one-time', rules: visible.filter(isPast) },
    ].filter((group) => group.rules.length > 0);
    const whoFor = (rule: Item) =>
      rule.shared
        ? 'Family chore'
        : forEveryone(rule)
          ? 'All children'
          : data.children
              .filter((c) => assignedTo(rule).some((x) => x.child_id === c.id))
              .map((c) => c.display_name)
              .join(', ') || 'No one yet';
    const filters = [
      { id: 'all', label: 'All' },
      ...data.children.map((c) => ({ id: c.id, label: (c.emoji || '🌱') + ' ' + c.display_name })),
      { id: 'family', label: 'Family' },
    ];
    // When filtered to one child, show only that child's status and Remove button.
    const choreRule = (rule: Item, kidId?: string) => {
          const assigned = assignedTo(rule);
          const rows = kidId ? assigned.filter((x) => x.child_id === kidId) : assigned;
          const claim = assigned.find(
            (x) => x.completed_by_child_id && ['pending', 'approved'].includes(x.status || ''),
          );
          const cur = data.currencies.find((x) => x.id === rule.currency_id);
          return (
            <details className="child-settings-card daily-chore-rule" key={rule.id}>
              <summary>
                <span className="child-group-avatar" aria-hidden="true">
                  <PipIcon value={rule.icon || '⭐'} />
                </span>
                <span className="rule-title">
                  <strong>{rule.name}</strong>
                  <small>{whoFor(rule)}</small>
                </span>
                <small className="rule-points">{starText('+' + format(rule.points, cur))}</small>
              </summary>
              <p>
                {rule.recurrence === 'daily'
                  ? 'Daily'
                  : rule.recurrence === 'custom'
                    ? (rule.days || []).map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')
                    : rule.recurrence === 'weekly'
                      ? 'Weekly'
                      : 'One time'}{' '}
                · Starts {rule.starts_on}
                {rule.ends_on ? ' · Ends ' + rule.ends_on : ''}
              </p>
              {rule.shared ? (
                <p>
                  {claim
                    ? (claim.status === 'pending' ? 'Waiting for approval: ' : 'Completed by ') +
                      (claim.completed_by_name || 'a child')
                    : assigned.some((x) => x.scheduled_today)
                      ? 'Available to complete today'
                      : 'Not scheduled today'}
                </p>
              ) : (
                rows.map((row) => {
                  const kid = data.children.find((c) => c.id === row.child_id);
                  return (
                    <div className="manage-row daily-assignment" key={row.id}>
                      <div>
                        <strong>
                          {kid?.emoji} {kid?.display_name || 'Child'}
                        </strong>
                        <p>
                          {row.scheduled_today === false
                            ? 'Not scheduled today'
                            : row.status === 'approved'
                              ? 'Done'
                              : row.status === 'pending'
                                ? 'Waiting for approval'
                                : 'Not completed'}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="daily-remove"
                        disabled={busy}
                        aria-label={
                          'Remove ' + rule.name + ' for ' + (kid?.display_name || 'child')
                        }
                        onClick={() => void archive('chore', row.id, row.child_id)}
                      >
                        Remove
                      </button>
                    </div>
                  );
                })
              )}
              <div className="daily-chore-controls">
                <button
                  type="button"
                  aria-haspopup="dialog"
                  disabled={busy}
                  onClick={() => openChoreEdit(rule.id)}
                >
                  {isBonus(rule) ? 'Edit bonus' : 'Edit chore'}
                </button>
                <button
                  type="button"
                  className="daily-remove-all"
                  disabled={busy}
                  onClick={() => void archiveFamilyChore(rule.id)}
                >
                  {rule.shared ? 'Remove family chore' : 'Remove for everyone'}
                </button>
              </div>
            </details>
          );
    };
    const rewards = (data.familyGoals || []).filter((g) => !kidId || g.child_id === kidId);
    const rewardRule = (g: Item) => {
      const kid = data.children.find((c) => c.id === g.child_id);
      const cur = data.currencies.find((x) => x.id === g.currency_id);
      return (
        <details className="child-settings-card daily-chore-rule" key={g.id}>
          <summary>
            <span className="child-group-avatar" aria-hidden="true">
              <PipIcon value={g.icon || '🎁'} />
            </span>
            <span className="rule-title">
              <strong>{g.name}</strong>
              <small>{kid?.display_name || 'Child'}</small>
            </span>
            <small className="rule-points">{starText(format(g.points, cur))}</small>
          </summary>
          <p>
            {g.repeatable ? 'Repeatable' : 'One-time'}
            {g.reward_pending ? ' · Waiting for approval' : ''}
          </p>
          <div className="daily-chore-controls">
            <button
              type="button"
              aria-haspopup="dialog"
              disabled={busy}
              onClick={() => openRewardEdit(g)}
            >
              Edit reward
            </button>
            <button
              type="button"
              className="daily-remove-all"
              disabled={busy}
              onClick={() => void archive('goal', g.id, g.child_id)}
            >
              Remove reward
            </button>
          </div>
        </details>
      );
    };
    return (
      <section className="task-section daily-chore-manager">
        <div className="panel chore-view-tabs manage-filter" role="group" aria-label="Show chores for">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={manageFilter === f.id}
              onClick={() => setManageFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="chore-page-heading">
          <h2>Manage chores</h2>
          <AnimatedButton aria-haspopup="dialog" className="add-item" disabled={busy} onClick={() => setPastOpen(true)}>
            ＋ Past chores
          </AnimatedButton>
          <AnimatedButton
            aria-haspopup="dialog"
            className="add-item"
            disabled={busy}
            onClick={() => setAdding('chore')}
          >
            ＋ Add chore
          </AnimatedButton>
        </div>
        {!visible.length && <p className="chore-empty">No chores here yet.</p>}
        {groups.map((group) => (
          <section className="chore-group" key={group.title}>
            {group.title && <h3 className="chore-group-title">{group.title}</h3>}
            {group.rules.map((rule) => choreRule(rule, kidId))}
          </section>
        ))}
        {manageFilter !== 'family' && (
          <>
            <div className="chore-page-heading">
              <h2>Manage bonuses</h2>
              <AnimatedButton
                aria-haspopup="dialog"
                className="add-item"
                disabled={busy || !data.children.length}
                onClick={() => setAdding('bonus')}
              >
                ＋ Add bonus
              </AnimatedButton>
            </div>
            {!bonuses.length && <p className="chore-empty">No bonuses here yet.</p>}
            <section className="chore-group">{bonuses.map((rule) => choreRule(rule, kidId))}</section>
            <div className="chore-page-heading">
              <h2>Manage rewards</h2>
              <AnimatedButton
                aria-haspopup="dialog"
                className="add-item"
                disabled={busy || !data.children.length}
                onClick={() => setAdding('goal')}
              >
                ＋ Add reward
              </AnimatedButton>
            </div>
            {!rewards.length && <p className="chore-empty">No rewards here yet.</p>}
            <section className="chore-group">{rewards.map(rewardRule)}</section>
          </>
        )}
      </section>
    );
  }
  function taskGrid(items: Item[] = chores, target: Child | null | undefined = child) {
    return (
      <div className="task-grid chore-grid">
        {orderedChores(items, (c) =>
          heldCards.has('chore-' + (target?.id || 'self') + '-' + c.id) ? 'todo' : choreState(c),
        ).map((c) => {
          const cardState = choreState(c),
            taskChild = target,
            taskCurrency = isParent
              ? data?.currencies.find((x) => x.id === c.currency_id) || currency
              : currency;
          const taskAmount = (v: number) => format(v, taskCurrency);
          const cardKey = 'chore-' + (taskChild?.id || 'self') + '-' + c.id,
            flipped = flippedCards.has(cardKey),
            detailsId = 'chore-details-' + cardKey;
          const unavailable =
            takenByOther(c) ||
            c.status === 'approved' ||
            (!isParent && c.status === 'pending') ||
            c.scheduled_today === false ||
            c.bonus_ready === false;
          const status = takenByOther(c)
            ? (c.status === 'pending' ? 'Waiting for approval · ' : 'Done by ') +
              (c.completed_by_name || 'another child')
            : c.status === 'approved'
              ? 'Already complete!'
              : c.status === 'pending'
                ? 'Waiting for approval'
                : c.scheduled_today === false
                  ? 'Not scheduled today'
                  : c.bonus_ready === false
                    ? 'Finish regular chores first'
                    : c.status === 'rejected'
                      ? 'Try again'
                      : isParent
                        ? 'Complete for ' + taskChild?.display_name
                        : 'Ready to complete';
          function turn(next: boolean, root: HTMLElement | null) {
            setCardFlipped(cardKey, next);
            if (root)
              requestAnimationFrame(() =>
                root
                  .querySelector<HTMLButtonElement>(
                    next ? '.chore-flip-surface' : '.chore-card-toggle',
                  )
                  ?.focus({ preventScroll: true }),
              );
          }
          return (
            <div
              className={
                'editable-card chore-card-shell illustrated-chore-card chore-state-' +
                cardState +
                (isDoneState(cardState) ? ' is-faded' : '') +
                (flipped ? ' is-flipped' : '')
              }
              key={c.id}
              style={choreCardStyle(c, cardState)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && flipped) {
                  e.stopPropagation();
                  turn(false, e.currentTarget);
                }
              }}
            >
              <div className="chore-flip-inner">
                <div className="chore-flip-front" inert={flipped} aria-hidden={flipped}>
                  <button
                    type="button"
                    className="task-card chore-card-toggle"
                    aria-expanded={flipped}
                    aria-controls={detailsId}
                    onClick={(e) =>
                      turn(true, e.currentTarget.closest<HTMLElement>('.chore-card-shell'))
                    }
                  >
                    <Art className="task-icon" emoji={c.icon || '⭐'} />
                    <FittedChoreText as="strong" className="chore-front-title" text={c.name} />
                    <ChoreReward
                      points={c.points}
                      currency={taskCurrency}
                      completed={cardState === 'completed'}
                    />
                    {isRepeatable(c) && (
                      <BonusDots done={c.times_done || 0} limit={c.daily_limit || 1} />
                    )}
                    <FittedChoreText
                      as="small"
                      className="chore-front-status"
                      text={
                        !takenByOther(c) && (cardState === 'pending' || cardState === 'completed')
                          ? ''
                          : cardState === 'pending'
                          ? takenByOther(c)
                            ? '⏳ Waiting · ' + (c.completed_by_name || 'another child')
                            : '⏳ Waiting for approval'
                          : takenByOther(c)
                            ? '✓ Done by ' + (c.completed_by_name || 'another child')
                            : cardState === 'completed'
                              ? '✓ Done'
                              : cardState === 'unavailable'
                                ? 'Not due today'
                                : c.bonus_ready === false
                                  ? '🔒 Finish chores'
                                  : ''
                      }
                    />
                  </button>
                  <SpeakButton
                    className="card-speaker"
                    compact
                    label={'Read ' + c.name + ' aloud'}
                    text={choreSpeech(c, taskCurrency)}
                  />
                </div>
                <div
                  className="chore-flip-back"
                  id={detailsId}
                  role="region"
                  aria-label={c.name + ' completion details'}
                  inert={!flipped}
                  aria-hidden={!flipped}
                  onClick={(e) => {
                    if (
                      e.target instanceof Element &&
                      !e.target.closest('button,.chore-flip-actions')
                    )
                      turn(false, e.currentTarget.closest<HTMLElement>('.chore-card-shell'));
                  }}
                >
                  <button
                    type="button"
                    className="chore-flip-surface"
                    aria-label={'Flip ' + c.name + ' back. ' + status + '. ' + taskAmount(c.points)}
                    onClick={(e) =>
                      turn(false, e.currentTarget.closest<HTMLElement>('.chore-card-shell'))
                    }
                  >
                    <span className="chore-flip-top">
                      <FittedChoreText as="strong" className="chore-back-title" text={c.name} />
                    </span>
                    <span className="chore-flip-info">
                      {!isParent ? (
                        goals.length > 0 && (
                          <MiniRewardBar
                            goals={goals}
                            balance={data?.balance || 0}
                            waiting={(data?.pending || []).reduce((sum, x) => sum + x.points, 0)}
                          />
                        )
                      ) : (
                        <>
                          <FittedChoreText
                            className="point-pill chore-back-amount"
                            text={'+' + taskAmount(c.points)}
                          />
                          <FittedChoreText className="chore-flip-status" text={status} />
                          {isParent &&
                            taskChild &&
                            status !== 'Complete for ' + taskChild.display_name && (
                              <FittedChoreText
                                as="small"
                                className="chore-back-child"
                                text={taskChild.display_name}
                              />
                            )}
                          {c.shared && <small>🤝 Family · one reward</small>}
                        </>
                      )}
                    </span>
                  </button>
                  {isParent && c.chore_id && editChoreButton(c.chore_id, c.name)}
                  {isParent &&
                    !c.shared &&
                    taskChild &&
                    deleteCardButton(
                      'Remove ' + c.name,
                      () => void archive('chore', c.id, taskChild.id),
                    )}
                  <div className="chore-flip-actions">
                    {/* Nothing to race on streak bonuses: only chores and extra tasks. */}
                    {!isParent &&
                      !unavailable &&
                      (!isBonus(c) || c.bonus_mode === 'manual') && (
                        <BeatSongButton disabled={busy} onClick={() => setSongChore(c)} />
                      )}
                    {(((!isParent || taskChild) && !unavailable) ||
                      cardState === 'completed' ||
                      cardState === 'pending') && (
                      <ChoreDoneButton
                        done={unavailable}
                        label={
                          unavailable
                            ? undefined
                            : isParent &&
                                (c.status === 'pending' || (isRepeatable(c) && c.times_waiting))
                              ? 'Approve'
                              : isBonus(c)
                                ? isParent
                                  ? 'Award'
                                  : 'Claim bonus'
                                : undefined
                        }
                        disabled={busy}
                        onClick={async () => {
                          const audio = prepareCompletionAudio();
                          if (
                            await mutate(
                              '/complete',
                              {
                                id: c.id,
                                ...(isParent ? { childId: taskChild?.id } : {}),
                                ...(isRepeatable(c) ? { timesDone: c.times_done || 0 } : {}),
                              },
                              isBonus(c)
                                ? isParent
                                  ? 'Bonus awarded!'
                                  : 'Great job! A grown-up will check.'
                                : isParent
                                  ? 'Chore completed for ' + taskChild?.display_name + '!'
                                  : 'Great job!',
                            )
                          ) {
                            finishCard(cardKey);
                            celebrate();
                            playCelebrationSound(audio);
                          }
                        }}
                      />
                    )}
                    {canUndo(c) && (
                      <button
                        type="button"
                        className="speak-button undo-chore"
                        disabled={busy}
                        onClick={() => void undoChore(c, cardKey)}
                      >
                        Undo completion
                      </button>
                    )}
                    {isParent &&
                      !c.shared &&
                      c.chore_id &&
                      choreLibrary.some(
                        (rule) =>
                          rule.id === c.chore_id &&
                          (rule.all_children || (rule.assigned_names?.length || 0) > 1),
                      ) && (
                        <button
                          type="button"
                          className="remove-all-chore"
                          disabled={busy}
                          onClick={() => void archiveFamilyChore(c.chore_id!)}
                        >
                          Remove for all children
                        </button>
                      )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }
  function bonusSection(visible: Child[]) {
    if (!data) return null;
    return (
      <div className="pip-motion-anchor bonus-motion-anchor">
        <section className="panel bonus-opportunities-panel">
          <div className="bonus-heading">
            <div className="bonus-heading-main">
              <h2>
                <AnimatedButton
                  type="button"
                  className="add-item bonus-toggle-action"
                  aria-expanded={bonusOpen}
                  aria-controls="bonus-opportunity-content"
                  onClick={() => setBonusOpen((old) => !old)}
                >
                  <img className="pip-star" src={pipIconUrl('star')} alt="" /> Earn Extra Stars
                </AnimatedButton>
              </h2>
            </div>
          </div>
          <AnimatedButton
            aria-haspopup="dialog"
            className="add-item"
            disabled={busy || !data.children.length}
            onClick={() => {
              setBonusOpen(true);
              setEditingChore(null);
              setAdding('bonus');
            }}
          >
            ＋ Add bonus
          </AnimatedButton>
          <SpeakButton
            compact
            label="Read bonus opportunities"
            text="Add bonus chores or completion bonuses."
          />
          <div id="bonus-opportunity-content" hidden={!bonusOpen} className="bonus-expand-content">
            {bonusOpen && (
              <>
                {visible.map((kid) => {
                  const items = familyBonuses.filter((c) => c.child_id === kid.id);
                  return (
                    <section className="child-chore-group bonus-child-group" key={kid.id}>
                      <h3>
                        <span className="child-group-avatar" aria-hidden="true">
                          {kid.emoji}
                        </span>
                        {kid.display_name}
                      </h3>
                      {items.length ? taskGrid(items, kid) : <p>No bonus opportunities yet.</p>}
                    </section>
                  );
                })}
                {!familyBonuses.length && (
                  <p className="bonus-hint">
                    Ideas: help with laundry, help a sibling, finish all daily chores, or a
                    seven-day chore streak. Add a bonus to make it available to your children.
                  </p>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    );
  }
  function rewardGrid(items: Item[], balance: number, cur?: Currency, targetId?: string) {
    return items.length ? (
      <div className="task-grid chore-grid reward-grid">
        {[...items].sort((x, y) => x.points - y.points).map((g) => {
          const ready = balance >= g.points && !g.reward_pending,
            cost = format(g.points, cur),
            progress = Math.max(0, Math.min(balance, g.points));
          return detailCard(
            g,
            'reward-' + (targetId || 'self') + '-' + g.id,
            'reward',
            <>
              <Art className="task-icon" emoji={g.icon || '🎁'} />
              <FittedChoreText as="strong" className="chore-front-title" text={g.name} />
              <ChoreReward points={g.points} currency={cur} cost />
              <progress aria-label={g.name + ' reward progress'} max={g.points} value={progress} />
              {g.reward_pending ? (
                <FittedChoreText as="small" className="chore-front-status" text="Requested" />
              ) : (
                !ready && (
                  <img className="reward-lock" src={pipIconUrl('lock')} alt="Locked" draggable={false} />
                )
              )}
            </>,
            <>
              <FittedChoreText className="point-pill chore-back-amount" text={cost} />
              <FittedChoreText
                className="chore-flip-status"
                text={
                  g.reward_pending
                    ? 'Waiting for parent'
                    : ready
                      ? 'Ready to request'
                      : format(Math.max(0, g.points - balance), cur) + ' to go'
                }
              />
              <progress aria-label={g.name + ' reward progress'} max={g.points} value={progress} />
            </>,
            goalSpeech(g, cur, balance),
            isParent ? null : (
              <button
                type="button"
                className="chore-done-button"
                disabled={busy || !ready}
                onClick={() => setPrize(g)}
              >
                Request reward
              </button>
            ),
            isParent && targetId ? () => void archive('goal', g.id, targetId) : undefined,
            undefined,
            undefined,
            isParent ? () => openRewardEdit(g) : undefined,
          );
        })}
      </div>
    ) : (
      <p>No active rewards yet.</p>
    );
  }
  function rewardHistory(entries: RewardHistory[]) {
    return (
      <details className="panel reward-history">
        <summary>📜 Reward history ({entries.length})</summary>
        {entries.length ? (
          entries.map((r) => {
            const cost = format(r.points, {
              id: '',
              name: '',
              kind: '',
              symbol: r.symbol,
              minor_units: r.minor_units,
            });
            const date = new Date(r.created_at).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              timeZone: data?.family.timezone,
            });
            const status =
              (
                {
                  pending: 'Waiting for approval',
                  approved: 'Waiting for delivery',
                  fulfilled: 'Received',
                  rejected: 'Refunded',
                  cancelled: 'Cancelled',
                } as Record<string, string>
              )[r.status] || r.status;
            const spokenStatus =
              (
                {
                  pending: 'Waiting for a grown-up.',
                  approved: "It's coming!",
                  fulfilled: 'You got it!',
                  rejected: 'Not this time. You got your ' + cost + ' back.',
                } as Record<string, string>
              )[r.status] || status;
            return (
              <div className="manage-row" key={r.id}>
                <div>
                  <strong>
                    <PipIcon value={r.icon || '🎁'} /> {r.name} · {starText(cost)}
                  </strong>
                  <p>
                    {date} · {status}
                  </p>
                </div>
                <SpeakButton
                  compact
                  label={'Read ' + r.name + ' history'}
                  text={r.name + '. ' + spokenStatus}
                />
              </div>
            );
          })
        ) : (
          <p>No rewards requested yet.</p>
        )}
      </details>
    );
  }
  function approvals() {
    if (!data) return null;
    const all = data.familyApprovals;
    const filter =
      approvalFilter === 'all' || data.children.some((c) => c.id === approvalFilter)
        ? approvalFilter
        : 'all';
    const matches = (x: ApprovalEntry) => filter === 'all' || x.child_id === filter;
    const pending = (all?.chores || []).filter(matches);
    const rewards = (all?.rewards || []).filter(matches);
    const amount = (x: ApprovalEntry) =>
      format(
        x.points,
        data.currencies.find((c) => c.id === x.currency_id),
      );
    const count = pending.length + rewards.length;
    return (
      <div className="pip-motion-anchor">
        <section className="panel approval-panel">
          <div className="approval-heading">
            <h2>Approvals</h2>
            <span className="approval-count">{count} open</span>
          </div>
          <label className="approval-filter">
            View requests from
            <ThemedSelect
              label="Filter approvals by child"
              value={filter}
              disabled={busy}
              onChange={setApprovalFilter}
              options={[
                {
                  value: 'all',
                  label:
                    'All children (' +
                    ((all?.chores.length || 0) + (all?.rewards.length || 0)) +
                    ')',
                },
                ...data.children.map((c) => ({
                  value: c.id,
                  label:
                    c.emoji +
                    ' ' +
                    c.display_name +
                    ' (' +
                    ((all?.chores.filter((x) => x.child_id === c.id).length || 0) +
                      (all?.rewards.filter((x) => x.child_id === c.id).length || 0)) +
                    ')',
                })),
              ]}
            />
          </label>
          {!all ? (
            <p>Approvals are loading…</p>
          ) : !count ? (
            <p>All caught up!</p>
          ) : (
            <>
              {!!pending.length && <h3 className="approval-group">Chores to approve</h3>}
              {pending.map((x) => (
                <div className="manage-row approval-row" key={x.id}>
                  <div>
                    <small className="approval-child">
                      {x.child_emoji} {x.child_name}
                    </small>
                    <strong>{x.name}</strong>
                    <p>
                      {x.day} · {starText(amount(x))}
                    </p>
                  </div>
                  <div className="form-actions">
                    <button
                      className="approval-accept"
                      aria-label={'Approve ' + x.name + ' for ' + x.child_name}
                      disabled={busy}
                      onClick={() =>
                        void mutate(
                          '/review',
                          { id: x.id, approve: true },
                          'Approved for ' + x.child_name + '.',
                        )
                      }
                    >
                      ✓
                    </button>
                    <button
                      className="approval-reject"
                      aria-label={'Reject ' + x.name + ' for ' + x.child_name}
                      disabled={busy}
                      onClick={() =>
                        void mutate(
                          '/review',
                          { id: x.id, approve: false },
                          'Rejected for ' + x.child_name + '.',
                        )
                      }
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
              {!!rewards.length && <h3 className="approval-group">Reward requests</h3>}
              {rewards.map((x) => (
                <div className="manage-row approval-row" key={x.id}>
                  <div>
                    <small className="approval-child">
                      {x.child_emoji} {x.child_name}
                    </small>
                    <strong>🎁 {x.name}</strong>
                    <p>
                      {starText(amount(x))} ·{' '}
                      {x.status === 'approved' ? 'Ready to deliver' : 'Awaiting approval'}
                    </p>
                  </div>
                  <div className="form-actions">
                    {x.status === 'pending' ? (
                      <>
                        <button
                          className="approval-accept"
                          aria-label={'Approve ' + x.name + ' for ' + x.child_name}
                          disabled={busy}
                          onClick={() =>
                            void mutate(
                              '/redemptions/review',
                              { id: x.id, action: 'approve' },
                              'Approved for ' + x.child_name + '.',
                            )
                          }
                        >
                          ✓
                        </button>
                        <button
                          className="approval-reject"
                          aria-label={'Reject ' + x.name + ' for ' + x.child_name}
                          disabled={busy}
                          onClick={() =>
                            void mutate(
                              '/redemptions/review',
                              { id: x.id, action: 'reject' },
                              'Refunded to ' + x.child_name + '.',
                            )
                          }
                        >
                          ✕
                        </button>
                      </>
                    ) : (
                      <button
                        className="approval-accept"
                        aria-label={'Mark ' + x.name + ' delivered to ' + x.child_name}
                        disabled={busy}
                        onClick={() =>
                          void mutate(
                            '/redemptions/review',
                            { id: x.id, action: 'fulfill' },
                            'Delivered to ' + x.child_name + '.',
                          )
                        }
                      >
                        Delivered
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </>
          )}
        </section>
      </div>
    );
  }
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--pip-primary', colors.primary);
    root.style.setProperty('--pip-secondary', colors.secondary);
    root.style.setProperty('--pip-bg', colors.bg);
    return () => {
      root.style.removeProperty('--pip-primary');
      root.style.removeProperty('--pip-secondary');
      root.style.removeProperty('--pip-bg');
    };
  }, [colors.primary, colors.secondary, colors.bg]);
  const vars = {
    '--pip-primary': colors.primary,
    '--pip-secondary': colors.secondary,
    '--pip-bg': colors.bg,
  } as CSSProperties;
  if (checking || startupError)
    return (
      <main className="pip-shell">
        <h1>Pip.</h1>
        <section className="panel">
          {startupError ? (
            <>
              <p role="alert">{startupError}</p>
              <AnimatedButton
                className="add-item"
                onClick={() => {
                  setChecking(true);
                  void checkSession().catch(() => {});
                }}
              >
                Retry connection
              </AnimatedButton>
            </>
          ) : (
            <p>Connecting to Pip…</p>
          )}
        </section>
      </main>
    );
  if (resetToken || forgot)
    return (
      <Recovery
        resetToken={resetToken}
        onClose={() => {
          setResetToken(null);
          setForgot(false);
          setUser(null);
          setPreviewChildId('');
          setData(null);
          void checkSession().catch(() => {});
        }}
      />
    );
  if (!user && sharedKids && !grownUp)
    return (
      <WhosPlaying
        kids={sharedKids}
        themes={themes}
        header={<PipLogo />}
        speaker={(text) => <SpeakButton compact text={text} />}
        picker={(value, onChange, length) => (
          <PicturePicker value={value} onChange={onChange} length={length} />
        )}
        loadBalances={async (logins) => {
          const result = await request<{ balances: (Currency & { login: string; balance: number })[] }>(
            '/tablet-balances',
            { logins },
          );
          return Object.fromEntries(
            result.balances.map((x) => [
              x.login,
              isStarCurrency(x) ? (
                <>
                  <img className="pip-star" src={pipIconUrl('star')} alt="stars" />
                  {x.balance.toLocaleString()}
                </>
              ) : (
                format(x.balance, x)
              ),
            ]),
          );
        }}
        onSignIn={async (login, sequence) => {
          await request('/login', { role: 'child', login, pictures: sequence });
          await checkSession();
        }}
        onGrownUp={() => setGrownUp(true)}
      />
    );
  if (!user)
    return (
      <Login
        onLogin={async () => {
          await checkSession();
          setGrownUp(false);
        }}
        onForgot={() => setForgot(true)}
        onBack={sharedKids ? () => setGrownUp(false) : undefined}
      />
    );
  return (
    <main
      className={'pip-shell themed-shell experiment-3d' + (!showSpeakers ? ' hide-read-aloud' : '')}
      data-page={page}
      data-dashboard={isParent ? 'parent' : 'child'}
      style={vars}
    >
      {celebration && (
        <BreakReturnConfetti
          key={celebration}
          onFinished={() => setCelebration((current) => (current === celebration ? null : current))}
        />
      )}
      <header className="pip-header">
        <PipLogo />
        {onSharedTablet && (
          <button type="button" className="tablet-done" onClick={() => void leaveTablet()}>
            <span className="tablet-face" aria-hidden="true">
              <PipIcon value={current?.emoji || '🌱'} />
            </span>
            <span aria-hidden="true">👋</span>
            All done
          </button>
        )}
        {!isParent && (
          <div className="header-read-page">
            <SpeakButton text={pageSpeech()} label={'Read ' + page + ' aloud'} compact />
            <button
              type="button"
              className="speak-button read-aloud-control is-compact"
              onClick={stopSpeaking}
              title="Stop reading"
              aria-label="Stop reading"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </button>
          </div>
        )}
      </header>
      {featureFlags.childAccountPreview &&
        isParent &&
        page === 'Home' &&
        !!data?.children.length && (
          <section className="panel child-preview-picker">
            <label>
              Preview child account
              <ThemedSelect
                label="Preview child account"
                value=""
                disabled={busy}
                onChange={(id) => {
                  if (id) switchPreview(id);
                }}
                options={[
                  { value: '', label: 'Choose child' },
                  ...data.children.map((c) => ({
                    value: c.id,
                    label: c.emoji + ' ' + c.display_name,
                  })),
                ]}
              />
            </label>
          </section>
        )}
      {error && (
        <div className="pip-error" role="alert">
          {error}{' '}
          <button aria-label="Dismiss error" onClick={() => setError('')}>
            ×
          </button>
        </div>
      )}
      {!data && (
        <section className="panel">
          <p>Loading your family…</p>
        </section>
      )}
      {data && page === 'Home' && (
        <>
          <section className="hero">
            <div className="greeting">
              <Art className="hero-avatar" emoji={current?.emoji || '🌱'} />
              <div>
                {isParent && <small>{data.family.name}</small>}
                <h2>
                  {greeting}, {current?.display_name}!
                </h2>
                <p>
                  {now.toLocaleDateString(undefined, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    timeZone: data.family.timezone,
                  })}
                </p>
              </div>
            </div>
            {isParent ? (
              <div className="family-balance-list">
                {homeChildren.map((c) => {
                  const b = homeBalances.find((x) => x.child_id === c.id),
                    cur = data.currencies.find((x) => x.id === c.currency_id);
                  const progress = todayProgress(personalAssignments.filter((a) => a.child_id === c.id));
                  const balance = format(b?.balance || 0, cur),
                    lifetime = format(b?.lifetime || 0, cur);
                  return (
                    <section
                      className={
                        'family-balance-card' + (hoveredBalance === c.id ? ' is-hovered' : '')
                      }
                      key={c.id}
                      onPointerEnter={(e) => {
                        if (e.pointerType === 'mouse') setHoveredBalance(c.id);
                      }}
                      onPointerLeave={() => setHoveredBalance((old) => (old === c.id ? null : old))}
                      onPointerCancel={() =>
                        setHoveredBalance((old) => (old === c.id ? null : old))
                      }
                    >
                      <div className="family-balance-heading">
                        <div className="family-balance-identity">
                          <span className="family-balance-avatar" aria-hidden="true">
                            {c.emoji || '🌱'}
                          </span>
                          <strong>{c.display_name}</strong>
                        </div>
                        <SpeakButton
                          compact
                          label={'Read balances for ' + c.display_name}
                          text={
                            c.display_name +
                            `. ${progress.done} of ${progress.total} chores done. Balance ` +
                            balance +
                            '.'
                          }
                        />
                      </div>
                      <div className="family-balance-values hero-stats">
                        <div
                          className="stat-card"
                          onPointerDown={(event) => {
                            if (!(event.target as Element).closest('button')) previewButtonSound();
                          }}>
                          <StatText icon={pipIconUrl('calendar')} label="Today" unit="chores done">
                            <strong className="balance-metric-amount">
                              {progress.done} / {progress.total}
                            </strong>
                          </StatText>
                        </div>
                        <div
                          className="stat-card"
                          onPointerDown={(event) => {
                            if (!(event.target as Element).closest('button')) previewButtonSound();
                          }}>
                          <StatText icon={pipIconUrl('piggy-bank')} label="Balance" unit={isStarCurrency(cur) ? 'stars' : cur?.symbol}>
                            <BalanceAmount value={b?.balance || 0} currency={cur} hideIcon />
                          </StatText>
                        </div>
                      </div>
                      <p className="family-lifetime">
                        Lifetime earned: <strong>{starText(lifetime)}</strong>
                      </p>
                    </section>
                  );
                })}
              </div>
            ) : (
              <>
                <div className="balance-grid hero-stats">
                  <div
                    className="stat-card"
                    onPointerDown={(event) => {
                      if (!(event.target as Element).closest('button')) previewButtonSound();
                    }}>
                    <StatText icon={pipIconUrl('calendar')} label="Today" unit="chores done">
                      <strong className="balance-metric-amount">
                        {myToday.done} / {myToday.total}
                      </strong>
                    </StatText>
                    <SpeakButton
                      compact
                      label="Read today's progress"
                      text={`You did ${myToday.done} of ${myToday.total} chores.`}
                    />
                  </div>
                  <div
                    className="stat-card"
                    onPointerDown={(event) => {
                      if (!(event.target as Element).closest('button')) previewButtonSound();
                    }}>
                    <StatText icon={pipIconUrl('piggy-bank')} label="Balance" unit={isStarCurrency(currency) ? 'stars' : currency?.symbol}>
                      <BalanceAmount value={data.balance} currency={currency} hideIcon />
                    </StatText>
                    <SpeakButton compact label="Read balance" text={'You have ' + fmt(data.balance)} />
                  </div>
                </div>
                <p className="lifetime">
                  Lifetime earned: <strong>{starText(fmt(data.lifetime))}</strong>{' '}
                  <SpeakButton
                    compact
                    label="Read lifetime earnings"
                    text={'All together you earned ' + fmt(data.lifetime)}
                  />
                </p>
              </>
            )}
          </section>
          {isParent && !data.children.length ? (
            <section className="panel">
              <h2>Let's get started!</h2>
              <p>Add a child to create their own chores, rewards and picture login.</p>
              <AnimatedButton
                aria-haspopup="dialog"
                className="add-item"
                onClick={() => setChildMode('create')}
              >
                Add a child
              </AnimatedButton>
            </section>
          ) : (
            <>
              {isParent && (
                <BalanceAdjustment
                  key={'home-balance-' + user?.id}
                  onHistory={() => setBalanceHistoryOpen(true)}
                  children={data.children}
                  currencies={data.currencies}
                  busy={busy}
                  onSave={(kid, amount, note, bonus) =>
                    mutate(
                      '/balance',
                      { childId: kid.id, amount, note, bonus, requestKey: requestKey() },
                      'Balance updated for ' + kid.display_name + '.',
                    )
                  }
                />
              )}
              {!isParent && data.adjustmentHistory && data.adjustmentHistory.entries.length > 0 && (
                <ChildBalanceUpdates
                  key={data.adjustmentHistory.entries[0].id}
                  initial={data.adjustmentHistory}
                  timezone={data.family.timezone}
                  previewChildId={previewing ? previewChildId : undefined}
                />
              )}
              {isParent ? (
                approvals()
              ) : (
                <>
                  {goals.length > 0 && (
                    <section
                      className="progress-card reward-bar-card kid-bar-card"
                      onClick={(e) => {
                        if ((e.target as Element).closest('button')) return;
                        playBar(e.currentTarget);
                        playBarSound(buttonGain(current?.button_volume ?? 50));
                      }}>
                      <div>
                        <strong>My rewards</strong>
                        <SpeakButton
                          compact
                          label="Read my rewards"
                          text="Your rewards! Tap one to hear it."
                        />
                      </div>
                      <RewardBar goals={goals} balance={data.balance} currency={currency} />
                    </section>
                  )}
                  {goals.length > 0 && (
                    <SavingFor
                      key={child?.id}
                      goals={goals}
                      savedId={child?.saving_for_goal_id}
                      balance={data.balance}
                      currency={currency}
                      busy={busy}
                      speech={(g) => goalSpeech(g, currency, data.balance)}
                      onPick={(id) => mutate('/saving-for', { id })}
                    />
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      {data && page === 'Chores' && (
        <>
          {!isParent && (
            <section
              className="progress-card kid-bar-card"
              onClick={(e) => {
                if ((e.target as Element).closest('button')) return;
                        playBar(e.currentTarget);
                        playBarSound(buttonGain(current?.button_volume ?? 50));
              }}>
              <div>
                <strong>Today's progress</strong>
                <span>
                  {done.length} of {chores.length} chores
                </span>
              </div>
              <progress max={Math.max(1, chores.length)} value={done.length} />
              <SpeakButton
                compact
                label="Read today's progress"
                text={`You did ${done.length} of ${chores.length} chores.`}
              />
            </section>
          )}
          {!isParent && bonuses.length > 0 && (
            <AnimatedButton
              type="button"
              className="add-item bonus-toggle-action bonus-jump"
              onClick={() => {
                void speak('Bonus chores! Tap one to hear it.');
                document.getElementById('extra-stars')?.scrollIntoView({
                  behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'auto'
                    : 'smooth',
                });
              }}
            >
              <img className="pip-star" src={pipIconUrl('star')} alt="" /> Extra Stars
            </AnimatedButton>
          )}
          {isParent && (
            <div className="panel chore-view-tabs chore-switch" role="group" aria-label="Chore views">
              <button
                type="button"
                aria-pressed={choreView === 'cards'}
                onClick={() => setChoreView('cards')}
              >
                Chores
              </button>
              <button
                type="button"
                aria-pressed={choreView === 'daily'}
                onClick={() => setChoreView('daily')}
              >
                Manage
              </button>
            </div>
          )}
          {isParent && choreView === 'daily'
            ? dailyChoreManager()
            : choreSections(
                data.children,
              )}
          {isParent && choreView === 'cards' && bonusSection(data.children)}
          {!isParent && bonuses.length > 0 && (
            <section id="extra-stars" className="panel bonus-opportunities-panel">
              <div className="bonus-heading">
                <h2>
                  <img className="pip-star" src={pipIconUrl('star')} alt="" /> Extra Stars
                </h2>
                <SpeakButton
                  compact
                  label="Read bonus opportunities"
                  text="Bonus chores! Tap one to hear it."
                />
              </div>
              {taskGrid(bonuses)}
            </section>
          )}
          {!isParent && choreSections(data.children, 'done')}
        </>
      )}
      {data && page === 'Rewards' && (
        <section className={'task-section' + (isParent ? '' : ' my-rewards-section')}>
          {isParent ? (
            <div className="task-section personal-chore-section rewards-title">
              <div className="chore-page-heading">
                <h2>All children’s rewards</h2>
                <AnimatedButton
                  aria-haspopup="dialog"
                  className="add-item"
                  disabled={!data.children.length || busy}
                  onClick={() => setAdding('goal')}
                >
                  ＋ Add reward
                </AnimatedButton>
              </div>
            </div>
          ) : (
            <h2>My rewards</h2>
          )}
          {isParent ? (
            rewardChildren.map((c) => {
              const cur = data.currencies.find((x) => x.id === c.currency_id),
                balance = homeBalances.find((x) => x.child_id === c.id)?.balance || 0;
              return (
                <section className="child-chore-group reward-child-group" key={c.id}>
                  <div className="reward-child-heading">
                    <h3>
                      <span className="child-group-avatar" aria-hidden="true">
                        {c.emoji || '🌱'}
                      </span>
                      {c.display_name}
                    </h3>
                    <p className="goal-intro">Available: {starText(format(balance, cur))}</p>
                  </div>
                  {rewardGrid(
                    (data.familyGoals || []).filter((g) => g.child_id === c.id),
                    balance,
                    cur,
                    c.id,
                  )}
                  {rewardHistory((data.familyRedemptions || []).filter((r) => r.child_id === c.id))}
                </section>
              );
            })
          ) : (
            <>
              <p className="goal-intro">Available: {starText(fmt(data.balance))}</p>
              {rewardGrid(goals, data.balance, currency, child?.id)}
              {rewardHistory(data.redemptions)}
            </>
          )}
          {isParent && !data.children.length && <p>Add a child to create rewards.</p>}
          {isParent && approvals()}
        </section>
      )}
      {page === 'Games' && (
        <>
          <section className="panel">
            <h2>🎮 Games</h2>
            <p>Coming soon!</p>
            <SpeakButton text="Games. Coming soon!" />
          </section>
          <RainbowDumpling
            key={current?.id ?? 'guest'}
            profileId={current?.id ?? 'guest'}
            volume={current?.button_volume ?? 50}
          />
        </>
      )}
      {data && page === 'Profile' && (
        <>
          <section className="panel settings-header">
            <div className="greeting">
              <Art className="profile-art" emoji={current?.emoji || '🌱'} />
              <div>
                <h2>My profile</h2>
                <p>{current?.display_name}</p>
              </div>
              <SpeakButton
                compact
                label="Read profile"
                text={'My profile. ' + (current?.display_name || '')}
              />
            </div>
            <div
              className="profile-settings-tabs"
              role="tablist"
              aria-label="Profile settings"
              onKeyDown={(e) => {
                const index = settingsTabs.findIndex((t) => t.id === activeSettings);
                const next =
                  e.key === 'ArrowRight' || e.key === 'ArrowDown'
                    ? (index + 1) % settingsTabs.length
                    : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                      ? (index + settingsTabs.length - 1) % settingsTabs.length
                      : e.key === 'Home'
                        ? 0
                        : e.key === 'End'
                          ? settingsTabs.length - 1
                          : -1;
                if (next < 0) return;
                e.preventDefault();
                setSettingsTab(settingsTabs[next].id);
                e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
              }}
            >
              {settingsTabs.map((t) => (
                <button
                  type="button"
                  role="tab"
                  key={t.id}
                  id={'settings-tab-' + t.id}
                  aria-selected={activeSettings === t.id}
                  aria-controls="profile-settings-panel"
                  tabIndex={activeSettings === t.id ? 0 : -1}
                  disabled={busy}
                  onClick={() => setSettingsTab(t.id)}
                >
                  <span aria-hidden="true">
                    <PipIcon value={t.icon} />
                  </span>
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </section>
          <div
            id="profile-settings-panel"
            className="profile-settings-panel"
            role="tabpanel"
            aria-labelledby={'settings-tab-' + activeSettings}
          >
            {activeSettings === 'display' && (
              <section className="panel profile-section settings-section">
                <h2>Display settings</h2>
                <p>Personalize your profile and dashboard.</p>
                <form
                  className="item-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void mutate('/profile', { name: profileName.trim() }, 'Name saved.');
                  }}
                >
                  <label>
                    Display name
                    <input
                      required={isParent}
                      maxLength={80}
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                    />
                  </label>
                  <AnimatedButton className="add-item" disabled={busy || (isParent && !profileName.trim())}>
                    Save name
                  </AnimatedButton>
                </form>
                <ProfileEmoji
                  key={current?.id}
                  value={current?.emoji || '🌱'}
                  busy={busy}
                  onSave={(emoji) => mutate('/profile', { emoji }, 'Emoji saved.')}
                />
                <h2>Dashboard theme</h2>
                <div className="theme-grid">
                  {(Object.keys(themes) as (keyof typeof themes)[]).map((key) => (
                    <button
                      type="button"
                      key={key}
                      disabled={busy}
                      aria-pressed={theme === key}
                      className={'theme-option ' + (theme === key ? 'active' : '')}
                      style={{ background: themes[key].bg }}
                      onClick={() => void mutate('/profile', { theme: key })}
                    >
                      <span
                        className="theme-swatch"
                        style={{
                          background:
                            'linear-gradient(125deg,' +
                            themes[key].primary +
                            ',' +
                            themes[key].secondary +
                            ')',
                        }}
                      />
                      {themes[key].name} {theme === key ? '✓' : ''}
                    </button>
                  ))}
                </div>
              </section>
            )}
            {activeSettings === 'sound' && (
              <section className="panel profile-section settings-section">
                <h2>Sound settings</h2>
                <p>Adjust how Pip sounds on your account.</p>
                {isParent && (
                  <fieldset className="voice-settings completion-sound-picker">
                    <legend>Chore complete sound</legend>
                    <p>Used on every parent and child profile.</p>
                    {COMPLETION_SOUNDS.map((sound) => (
                      <div key={sound.id}>
                        <label>
                          <input
                            type="radio"
                            name="completion-sound"
                            checked={completionSound === sound.id}
                            disabled={busy}
                            onChange={() =>
                              void mutate('/completion-sound', { sound: sound.id }, 'Sound saved.')
                            }
                          />
                          {sound.label}
                        </label>
                        <button
                          type="button"
                          data-silent-click
                          className="speak-button"
                          aria-label={'Play ' + sound.label}
                          onClick={() => playCelebrationSound(prepareCompletionAudio(), sound.id)}
                        >
                          Play
                        </button>
                      </div>
                    ))}
                  </fieldset>
                )}
                {isParent && (
                  <section className="voice-settings">
                    <h2>Read aloud buttons</h2>
                    <label className="toggle-row">
                      <input
                        type="checkbox"
                        checked={showSpeakers}
                        disabled={busy}
                        onChange={async (ev) => {
                          const next = ev.target.checked;
                          setSpeakerOverride(next);
                          if (
                            !(await mutate(
                              '/speaker-buttons',
                              { show: next },
                              'Speaker preference saved.',
                            ))
                          )
                            setSpeakerOverride(null);
                        }}
                      />{' '}
                      Show speaker buttons on my parent account
                    </label>
                  </section>
                )}
                <ButtonVolumeSettings
                  key={'self-volume-' + current?.id}
                  profile={current || {}}
                  busy={busy}
                  live
                  onSave={(volume) => mutate('/button-volume', { volume }, 'Volume saved.')}
                />
                <VoiceSettings />
              </section>
            )}
            {isParent && activeSettings === 'rewards' && (
              <BalanceAdjustment
                key={user?.id}
                children={data.children}
                currencies={data.currencies}
                busy={busy}
                onSave={(kid, amount, note, bonus) =>
                  mutate(
                    '/balance',
                    { childId: kid.id, amount, note, bonus, requestKey: requestKey() },
                    'Balance updated for ' + kid.display_name + '.',
                  )
                }
              />
            )}
            {isParent &&
              (activeSettings === 'children' ||
                activeSettings === 'rewards' ||
                activeSettings === 'sound') && (
                <section
                  className={
                    'panel profile-section settings-section' +
                    (activeSettings === 'sound' && !childSoundOpen ? ' is-collapsed' : '')
                  }
                >
                  <div className="settings-child-heading">
                    <h2>
                      {activeSettings === 'sound' ? (
                        <button
                          type="button"
                          className="collapse-toggle"
                          aria-expanded={childSoundOpen}
                          onClick={() => setChildSoundOpen((open) => !open)}
                        >
                          Child sound settings <span aria-hidden="true">▾</span>
                        </button>
                      ) : activeSettings === 'children'
                          ? 'Manage children'
                          : (
                        'Child reward settings'
                      )}
                    </h2>
                    {activeSettings === 'children' && (
                      <AnimatedButton
                        aria-haspopup="dialog"
                        type="button"
                        className="add-item"
                        disabled={busy}
                        onClick={() => setChildMode('create')}
                      >
                        ＋ Add child
                      </AnimatedButton>
                    )}
                  </div>
                  <label>
                    View settings for
                    <ThemedSelect
                      label="View child settings for"
                      value={profileChildFilter}
                      disabled={busy || !data.children.length}
                      onChange={setProfileChildFilter}
                      options={[
                        { value: 'all', label: 'All children' },
                        ...data.children.map((c) => ({
                          value: c.id,
                          label: c.emoji + ' ' + c.display_name,
                        })),
                      ]}
                    />
                  </label>
                  {!data.children.length ? (
                    <p>Add a child to manage their settings.</p>
                  ) : (
                    <>
                      {profileChildFilter === 'all' && activeSettings === 'sound' && (
                        <section className="bulk-child-settings">
                          <h3>Apply sound settings to all children</h3>
                          <p>
                            Save a setting here to replace that preference for every child.
                            Individual settings are below.
                          </p>
                          <ButtonVolumeSettings
                            profile={{ button_volume: 50 }}
                            busy={busy}
                            onSave={(volume) =>
                              applyAllChildren(
                                '/button-volume',
                                { volume },
                                'Set button volume to ' + volume + '%',
                              )
                            }
                          />
                        </section>
                      )}
                      {profileChildFilter === 'all' && activeSettings === 'rewards' && (
                        <section className="bulk-child-settings">
                          <h3>Apply settings to all children</h3>
                          <p>
                            Choose a rule to change it for everyone. Existing balances remain
                            separate.
                          </p>
                          <h4>Chore approval</h4>
                          <div className="form-actions">
                            <button
                              type="button"
                              disabled={
                                busy || data.children.every((c) => c.require_chore_approval)
                              }
                              onClick={() =>
                                void applyAllChildren(
                                  '/settings',
                                  { requireChoreApproval: true },
                                  'Require chore approval',
                                )
                              }
                            >
                              Require for all
                            </button>
                            <button
                              type="button"
                              disabled={
                                busy || data.children.every((c) => !c.require_chore_approval)
                              }
                              onClick={() =>
                                void applyAllChildren(
                                  '/settings',
                                  { requireChoreApproval: false },
                                  'Turn off chore approval',
                                )
                              }
                            >
                              Turn off for all
                            </button>
                          </div>
                          <h4>Reward approval</h4>
                          <div className="form-actions">
                            <button
                              type="button"
                              disabled={
                                busy || data.children.every((c) => c.require_redemption_approval)
                              }
                              onClick={() =>
                                void applyAllChildren(
                                  '/settings',
                                  { requireRedemptionApproval: true },
                                  'Require reward approval',
                                )
                              }
                            >
                              Require for all
                            </button>
                            <button
                              type="button"
                              disabled={
                                busy || data.children.every((c) => !c.require_redemption_approval)
                              }
                              onClick={() =>
                                void applyAllChildren(
                                  '/settings',
                                  { requireRedemptionApproval: false },
                                  'Turn off reward approval',
                                )
                              }
                            >
                              Turn off for all
                            </button>
                          </div>
                          <label>
                            Reward currency for all
                            <ThemedSelect
                              label="Reward currency for all children"
                              value={
                                data.children.every(
                                  (c) => c.currency_id === data.children[0]?.currency_id,
                                )
                                  ? data.children[0].currency_id
                                  : ''
                              }
                              placeholder="Mixed currencies — choose to change"
                              disabled={busy}
                              onChange={(value) =>
                                void applyAllChildren(
                                  '/settings',
                                  { currencyId: value },
                                  'Change reward currency to ' +
                                    currencyName(data.currencies.find((c) => c.id === value)!),
                                )
                              }
                              options={data.currencies.map((c) => ({
                                value: c.id,
                                label: currencyName(c) + ' (' + currencyLabel(c) + ')',
                              }))}
                            />
                          </label>
                          <p>
                            Currency changes are blocked if any affected child has active chores,
                            rewards or pending requests.
                          </p>
                        </section>
                      )}
                      {profileChildren.map((kid) => (
                        <section className="child-settings-card" key={kid.id}>
                          <h3>
                            <span className="child-group-avatar" aria-hidden="true">
                              {kid.emoji || '🌱'}
                            </span>
                            {kid.display_name}
                          </h3>
                          {activeSettings === 'children' && (
                            <>
                              <ChildProfileForm
                                key={kid.id}
                                child={kid}
                                busy={busy}
                                onSave={(name, emoji) =>
                                  mutate(
                                    '/children/profile',
                                    { childId: kid.id, name, emoji },
                                    'Child profile updated.',
                                  )
                                }
                              />
                              <h2>Child login</h2>
                              <p>
                                Child login code:{' '}
                                <strong className="login-code">{kid.login || 'Unavailable'}</strong>
                              </p>
                              <ChildAccess
                                key={kid.id}
                                child={kid}
                                busy={busy}
                                onRefresh={() => setRevision((x) => x + 1)}
                              />
                              <AnimatedButton
                                aria-haspopup="dialog"
                                className="add-item"
                                disabled={busy}
                                onClick={() => {
                                  setResetChildId(kid.id);
                                  setChildMode('reset');
                                }}
                              >
                                Set password for {kid.display_name}
                              </AnimatedButton>
                              <div className="child-delete-area">
                                <button
                                  type="button"
                                  className="delete-child-button"
                                  disabled={busy}
                                  onClick={() => void deleteChild(kid)}
                                  aria-label={'Delete ' + kid.display_name}
                                >
                                  Delete child
                                </button>
                              </div>
                            </>
                          )}
                          {activeSettings === 'sound' && (
                            <>
                              <ButtonVolumeSettings
                                key={'child-volume-' + kid.id}
                                profile={kid}
                                busy={busy}
                                onSave={(volume) =>
                                  mutate(
                                    '/button-volume',
                                    { volume, childId: kid.id },
                                    'Child volume saved.',
                                  )
                                }
                              />
                            </>
                          )}
                          {activeSettings === 'rewards' && (
                            <>
                              <h2>Approval requirements</h2>
                              <label className="toggle-row">
                                <input
                                  type="checkbox"
                                  checked={kid.require_chore_approval}
                                  disabled={busy}
                                  onChange={(e) =>
                                    void mutate('/settings', {
                                      childId: kid.id,
                                      requireChoreApproval: e.target.checked,
                                    })
                                  }
                                />{' '}
                                Require chore approval
                              </label>
                              <label className="toggle-row">
                                <input
                                  type="checkbox"
                                  checked={kid.require_redemption_approval}
                                  disabled={busy}
                                  onChange={(e) =>
                                    void mutate('/settings', {
                                      childId: kid.id,
                                      requireRedemptionApproval: e.target.checked,
                                    })
                                  }
                                />{' '}
                                Require reward approval
                              </label>
                              <label>
                                Reward currency
                                <ThemedSelect
                                  label={'Reward currency for ' + kid.display_name}
                                  value={kid.currency_id}
                                  disabled={busy}
                                  onChange={(value) =>
                                    void mutate('/settings', { childId: kid.id, currencyId: value })
                                  }
                                  options={data.currencies.map((c) => ({
                                    value: c.id,
                                    label: currencyName(c) + ' (' + currencyLabel(c) + ')',
                                  }))}
                                />
                              </label>
                            </>
                          )}
                        </section>
                      ))}
                    </>
                  )}
                </section>
              )}
            {isParent && activeSettings === 'rewards' && (
              <section className="panel settings-section">
                <h2>Reward currencies</h2>
                <CurrencyForm
                  busy={busy}
                  onSave={(name, symbol, kind) =>
                    mutate('/currencies', { name, symbol, kind }, 'Currency created.')
                  }
                />
              </section>
            )}
            {activeSettings === 'account' && (
              <>
                {isParent && !!data?.children.length && (
                  <section className="panel settings-section child-preview-picker">
                    <label>
                      Switch to child account
                      <ThemedSelect
                        label="Switch to child account"
                        value={switchChildId}
                        disabled={busy}
                        onChange={setSwitchChildId}
                        options={[
                          { value: '', label: 'Choose child' },
                          ...data.children.map((c) => ({
                            value: c.id, label: c.emoji + ' ' + c.display_name,
                          })),
                        ]}
                      />
                    </label>
                    <div className="form-actions">
                      <AnimatedButton className="add-item" disabled={busy || !switchChildId}
                        onClick={() => void switchChildAccount(switchChildId)}>Switch account</AnimatedButton>
                      <AnimatedButton className="add-item" disabled={busy || !switchChildId}
                        onClick={() => openChildWindow(switchChildId)}>Open in new tab</AnimatedButton>
                    </div>
                  </section>
                )}
                {isParent && (
                  <section className="panel profile-section settings-section">
                    <h2>Shared tablet</h2>
                    <label className="toggle-row">
                      <input
                        type="checkbox"
                        checked={!!sharedKids}
                        onChange={(e) => updateSharedKids(e.target.checked ? familyTiles() : null)}
                      />{' '}
                      This is a shared tablet
                    </label>
                    <p>
                      Kids tap their face to sign in, and are signed out after they walk away. Only
                      this device changes.
                    </p>
                  </section>
                )}
                {isParent && (
                  <section className="panel settings-section">
                    <h2>Parents</h2>
                    <ParentAccounts busy={busy} onSave={(path, body) => mutate(path, body)} />
                  </section>
                )}
                {isParent && (
                  <section className="panel settings-section">
                    <h2>Account security</h2>
                    <PasswordForm
                      busy={busy}
                      onSave={(currentPassword, newPassword) =>
                        mutate(
                          '/password',
                          { currentPassword, newPassword },
                          'Password changed. Other sessions signed out.',
                        )
                      }
                    />
                  </section>
                )}
                <section className="panel settings-section">
                  <h2>Account</h2>
                  <p>Profile, chores and rewards are synced to your Pip account.</p>
                  <AnimatedButton
                    className="add-item"
                    disabled={busy}
                    onClick={() => (previewing ? switchPreview('') : onSharedTablet ? void leaveTablet() : accountContext && !isParent ? void returnToParentAccount() : void logout())}
                  >
                    {onSharedTablet
                      ? 'All done'
                      : previewing || (accountContext && !isParent)
                        ? 'Back to parent'
                        : 'Sign out / switch account'}
                  </AnimatedButton>
                </section>
              </>
            )}
          </div>
        </>
      )}
      {pastOpen && isParent && data && (
        <PastChoresForm
          chores={data.pastChores || []}
          children={data.children}
          busy={busy}
          close={() => setPastOpen(false)}
          onAdd={(body) => mutate('/items', { ...body, kind: 'chore' }, 'Saved!')}
          onDelete={async (chore) =>
            confirm('Delete "' + chore.name + '" from past chores? Earned stars and history stay.') &&
            mutate('/chores/forget', { id: chore.id }, 'Deleted.')
          }
        />
      )}
      {balanceHistoryOpen && isParent && data && (
        <ParentBalanceHistory
          children={data.children}
          timezone={data.family.timezone}
          close={() => setBalanceHistoryOpen(false)}
        />
      )}
      {editingChore && isParent && data && (
        <ItemForm
          key={'edit-' + editingChore.id}
          kind="chore"
          bonus={isBonus(editingChore)}
          initialItem={editingChore}
          busy={busy}
          currency={data.currencies.find((c) => c.id === editingChore.currency_id)}
          children={data.children}
          currencies={data.currencies}
          close={() => setEditingChore(null)}
          onSave={async (body) => {
            const ok = await mutate(
              '/chores/edit',
              { ...body, id: editingChore.id },
              isBonus(editingChore) ? 'Bonus updated.' : 'Chore updated.',
            );
            if (ok) setEditingChore(null);
            return ok;
          }}
        />
      )}
      {editingReward && isParent && data && (
        <ItemForm
          key={'edit-' + editingReward.id}
          kind="goal"
          initialItem={editingReward}
          busy={busy}
          currency={data.currencies.find((c) => c.id === editingReward.currency_id)}
          children={data.children}
          currencies={data.currencies}
          selectedChildId={editingReward.child_id}
          close={() => setEditingReward(null)}
          onSave={async (body) => {
            const ok = await mutate(
              '/rewards/edit',
              { ...body, id: editingReward.id },
              'Reward updated.',
            );
            if (ok) setEditingReward(null);
            return ok;
          }}
        />
      )}
      {adding && isParent && data && (adding === 'chore' || data.children.length > 0) && (
        <ItemForm
          key={adding}
          kind={adding === 'bonus' ? 'chore' : adding}
          bonus={adding === 'bonus'}
          busy={busy}
          currency={
            adding === 'goal'
              ? data.currencies.find((c) => c.id === rewardChildren[0]?.currency_id) || currency
              : currency
          }
          children={data.children}
          currencies={data.currencies}
          close={() => setAdding(null)}
          onSave={async (body) => {
            const ok = await mutate(
              '/items',
              { ...body, kind: adding === 'bonus' ? 'chore' : adding },
              'Saved!',
            );
            if (ok) setAdding(null);
            return ok;
          }}
        />
      )}
      {prize && (
        <div className="modal-shade" onClick={closePrizeBox}>
          <section
            className="task-modal prize-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="prize-question"
            onClick={(ev) => ev.stopPropagation()}
            onKeyDown={(ev) => {
              if (ev.key === 'Escape') closePrizeBox();
            }}
          >
            <div className="modal-icon" aria-hidden="true">
              <PipIcon value={prize.icon || '🎁'} />
            </div>
            <h2 id="prize-question">Do you want this prize?</h2>
            <p>
              {prize.name} · {starText(fmt(prize.points))}
            </p>
            <SpeakButton compact label="Read the question" text="Do you want this prize?" />
            <div className="prize-choices">
              <button type="button" autoFocus onClick={closePrizeBox}>
                No
              </button>
              <button type="button" disabled={busy} onClick={() => void redeem(prize)}>
                Yes
              </button>
            </div>
          </section>
        </div>
      )}
      {childMode && isParent && (childMode === 'create' || resetChild) && (
        <ChildForm
          key={childMode + (resetChildId || '')}
          mode={childMode}
          targetName={resetChild?.display_name}
          busy={busy}
          close={() => {
            setChildMode(null);
            setResetChildId(null);
          }}
          onSave={async (name, emoji, pictures) => {
            const ok =
              childMode === 'create'
                ? await mutate(
                    '/children',
                    { name, emoji },
                    'Child created. Generate their setup code in Profile.',
                  )
                : await mutate(
                    '/children/reset',
                    { childId: resetChild?.id, pictures },
                    'Picture password reset for ' +
                      resetChild?.display_name +
                      '. Previous child sessions signed out.',
                  );
            if (ok) {
              setChildMode(null);
              setResetChildId(null);
              setSettingsTab('children');
              setProfileChildFilter('all');
              setPage('Profile');
            }
            return ok;
          }}
        />
      )}
      {(page !== 'Games' || featureFlags.gamesReadPageFooter) && isParent && showSpeakers && (
        <footer className="read-page-footer">
          <div className="read-page-bar">
            <SpeakButton text={pageSpeech()} label={'Read ' + page + ' aloud'} />
            <button
              type="button"
              className="speak-button read-aloud-control"
              onClick={stopSpeaking}
              aria-label="Stop reading"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
              <span>Stop</span>
            </button>
          </div>
        </footer>
      )}
      <nav aria-label="Main navigation">
        {tabs.map(([name, icon]) => (
          <button
            key={name}
            aria-current={page === name ? 'page' : undefined}
            onClick={(e) => {
              if (name === 'Profile') bounceProfileEmoji(e.currentTarget);
              if (page === name) {
                window.scrollTo({
                  top: 0,
                  behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'instant'
                    : 'smooth',
                });
                return;
              }
              setPage(name);
              setFlippedCards(new Set());
              setAdding(null);
              setEditingChore(null);
              setEditingReward(null);
              setBalanceHistoryOpen(false);
            }}
          >
            {name === 'Profile' ? (
              <Art className="nav-art" emoji={current?.emoji || '🌱'} />
            ) : (
              <span>
                <PipIcon value={icon} />
              </span>
            )}
            {name}
          </button>
        ))}
      </nav>
      {onSharedTablet && (
        <IdleSignOut
          paused={songPlaying}
          emoji={current?.emoji || '🌱'}
          onAsk={() => void speak('Are you still there?')}
          onSignOut={leaveTablet}
        />
      )}
      {songChore && (
        <BeatTheSong
          chore={songChore}
          busy={busy}
          colors={colors}
          speaker={(text, label) => <SpeakButton compact text={text} label={label} />}
          onPlayingChange={setSongPlaying}
          onClose={() => setSongChore(null)}
          onDone={async (c) => {
            const audio = prepareCompletionAudio();
            const message = isBonus(c) ? 'Great job! A grown-up will check.' : 'Great job!';
            // The count may have changed while the song played, so send today's current one.
            const latest = data?.chores.find((x) => x.id === c.id) || c;
            if (
              await mutate(
                '/complete',
                {
                  id: c.id,
                  ...(isRepeatable(latest) ? { timesDone: latest.times_done || 0 } : {}),
                },
                message,
              )
            ) {
              finishCard(choreKey(c));
              celebrate();
              playCelebrationSound(audio);
            }
          }}
        />
      )}
    </main>
  );
}

function PastChoresForm({
  chores,
  children,
  busy,
  close,
  onAdd,
  onDelete,
}: {
  chores: PastChore[];
  children: Child[];
  busy: boolean;
  close: () => void;
  onAdd: (body: object) => Promise<boolean>;
  onDelete: (chore: PastChore) => Promise<boolean>;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [who, setWho] = useState('all');
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const toggle = <T,>(list: T[], value: T) =>
    list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
  async function addPicked() {
    for (const chore of chores.filter((c) => picked.includes(c.id))) {
      const added = await onAdd({
        name: chore.name,
        icon: chore.icon || '⭐',
        color: chore.color,
        points: chore.points,
        scope: who === 'all' || who === 'shared' ? who : 'selected',
        childIds: who === 'all' || who === 'shared' ? undefined : [who],
        recurrence: days.length === 7 ? 'daily' : 'custom',
        days: days.length === 7 ? undefined : days,
      });
      // Stop on an error and keep only what still needs adding ticked.
      if (!added) return;
      setPicked((list) => list.filter((id) => id !== chore.id));
    }
    close();
  }
  return (
    <div className="modal-shade" onClick={close}>
      <section
        className="task-modal scroll-modal past-chores"
        role="dialog"
        aria-modal="true"
        aria-label="Add from past chores"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="close-modal" aria-label="Close" onClick={close}>
          ×
        </button>
        <h2>Past chores</h2>
        {!chores.length && <p>No chores to reuse yet.</p>}
        {chores.map((c) => (
          <div className="past-chore-row" key={c.id}>
            <label>
              <input type="checkbox" checked={picked.includes(c.id)} onChange={() => setPicked(toggle(picked, c.id))} />
              <span>
                <PipIcon value={c.icon || '⭐'} /> {c.name} (+{c.points}){c.in_use && <small> · already in use</small>}
              </span>
            </label>
            {!c.in_use && (
              <button
                type="button"
                className="past-chore-delete"
                aria-label={'Delete ' + c.name}
                disabled={busy}
                onClick={async () => {
                  if (await onDelete(c)) setPicked((list) => list.filter((id) => id !== c.id));
                }}
              >
                Delete
              </button>
            )}
          </div>
        ))}
        <h3>Who</h3>
        <select aria-label="Who gets these chores" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="all">All children</option>
          <option value="shared">Family chore</option>
          {children.map((c) => (
            <option key={c.id} value={c.id}>
              {c.display_name}
            </option>
          ))}
        </select>
        <h3>Days</h3>
        <div className="past-chore-days">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, day) => (
            <label key={label}>
              <input type="checkbox" checked={days.includes(day)} onChange={() => setDays(toggle(days, day))} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <AnimatedButton className="complete-btn" disabled={busy || !picked.length || !days.length} onClick={() => void addPicked()}>
          Add {picked.length || ''} {picked.length === 1 ? 'chore' : 'chores'}
        </AnimatedButton>
      </section>
    </div>
  );
}
function ItemForm({
  kind,
  busy,
  currency: initialCurrency,
  selectedChildId,
  children,
  currencies,
  close,
  onSave,
  initialItem,
  bonus = false,
}: {
  kind: ItemKind;
  initialItem?: Item;
  bonus?: boolean;
  busy: boolean;
  currency?: Currency;
  selectedChildId?: string;
  children: Child[];
  currencies: Currency[];
  close: () => void;
  onSave: (body: object) => Promise<boolean>;
}) {
  const [scope, setScope] = useState<'all' | 'selected' | 'shared'>(() =>
      kind === 'chore' && selectedChildId ? 'selected' : 'all',
    ),
    [childIds, setChildIds] = useState<string[]>(() =>
      kind === 'goal'
        ? selectedChildId
          ? [selectedChildId]
          : children.map((c) => c.id)
        : selectedChildId
          ? [selectedChildId]
          : [],
    );
  const targets =
    kind === 'chore' && scope !== 'selected'
      ? children
      : children.filter((c) => childIds.includes(c.id));
  const currency = initialItem
    ? initialCurrency
    : kind === 'chore' && scope !== 'selected'
      ? currencies[0]
      : currencies.find((c) => c.id === targets[0]?.currency_id) ||
        initialCurrency ||
        currencies[0];
  const mixed = !initialItem && targets.some((c) => c.currency_id !== currency?.id);
  const itemLabel = bonus ? 'bonus' : kind === 'goal' ? 'reward' : 'chore';
  const [bonusMode, setBonusMode] = useState<'manual' | 'daily' | 'weekly'>(() =>
    initialItem?.bonus_mode && initialItem.bonus_mode !== 'none'
      ? initialItem.bonus_mode
      : 'manual',
  );
  const [repeatable, setRepeatable] = useState(initialItem?.repeatable || false);
  const [dailyLimit, setDailyLimit] = useState(String(initialItem?.daily_limit || 1));
  const [name, setName] = useState(initialItem?.name || ''),
    [points, setPoints] = useState(
      initialItem
        ? (initialItem.points / 10 ** (currency?.minor_units || 0)).toFixed(
            currency?.minor_units || 0,
          )
        : currency?.minor_units
          ? '1.00'
          : kind === 'chore'
            ? bonus
              ? '3'
              : '1'
            : '10',
    ),
    [icon, setIcon] = useState(
      initialItem?.icon || (bonus || kind === 'chore' ? 'pip:star' : 'pip:rewards'),
    ),
    [color, setColor] = useState(initialItem?.color || (kind === 'chore' ? '#63d996' : '#ffab5e')),
    [recurrence, setRecurrence] = useState(initialItem?.recurrence || 'daily'),
    [startsOn, setStartsOn] = useState(initialItem?.starts_on || ''),
    [endsOn, setEndsOn] = useState(initialItem?.ends_on || ''),
    [days, setDays] = useState<number[]>(initialItem?.days || []),
    [error, setError] = useState('');
  return (
    <div className="modal-shade" onClick={close}>
      <section
        className={'task-modal scroll-modal' + (bonus ? ' bonus-modal' : '')}
        role="dialog"
        aria-modal="true"
        aria-label={(initialItem ? 'Edit ' : 'Add ') + itemLabel}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="close-modal" aria-label="Close" onClick={close}>
          ×
        </button>
        <h2>
          {initialItem ? 'Edit' : 'Add'} {itemLabel}
        </h2>
        <form
          className="item-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setError('');
            const value = toMinor(points, currency);
            if (!Number.isSafeInteger(value) || value <= 0) {
              setError('Enter a positive reward amount.');
              return;
            }
            if (
              mixed ||
              (!initialItem && (kind === 'goal' || scope === 'selected') && !childIds.length)
            ) {
              setError('Select at least one child with the same reward currency.');
              return;
            }
            if (
              !(await onSave({
                name,
                points: value,
                icon,
                color,
                recurrence,
                startsOn,
                endsOn,
                days,
                ...(bonus
                  ? { bonusMode, dailyLimit: bonusMode === 'manual' ? Number(dailyLimit) : 1 }
                  : {}),
                ...(initialItem
                  ? kind === 'goal'
                    ? { repeatable }
                    : {}
                  : kind === 'chore'
                    ? { scope, childIds }
                    : { childIds, repeatable }),
              }))
            )
              setError('Could not save. See the error on the dashboard.');
          }}
        >
          {kind === 'goal' && !initialItem && (
            <fieldset className="assignment-options">
              <legend>Available to</legend>
              <p>
                Each checked child receives their own reward and redeems it with their own balance.
              </p>
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={children.length > 0 && children.every((c) => childIds.includes(c.id))}
                  disabled={!children.length || busy}
                  onChange={(e) => setChildIds(e.target.checked ? children.map((c) => c.id) : [])}
                />{' '}
                All children
              </label>
              {children.map((c) => (
                <label key={c.id} className="toggle-row">
                  <input
                    type="checkbox"
                    checked={childIds.includes(c.id)}
                    disabled={busy}
                    onChange={(e) =>
                      setChildIds((old) =>
                        e.target.checked ? [...old, c.id] : old.filter((x) => x !== c.id),
                      )
                    }
                  />{' '}
                  {c.emoji} {c.display_name}
                </label>
              ))}
              {mixed && (
                <p className="pip-error">
                  Children use different reward currencies. Create separate rewards for each
                  currency.
                </p>
              )}
            </fieldset>
          )}
          {kind === 'goal' && (
            <fieldset className="assignment-options">
              <legend>Reward type</legend>
              <label className="toggle-row">
                <input
                  type="radio"
                  name="reward-type"
                  checked={!repeatable}
                  disabled={busy}
                  onChange={() => setRepeatable(false)}
                />{' '}
                One-time
              </label>
              <label className="toggle-row">
                <input
                  type="radio"
                  name="reward-type"
                  checked={repeatable}
                  disabled={busy}
                  onChange={() => setRepeatable(true)}
                />{' '}
                Repeatable
              </label>
              <p>
                {repeatable
                  ? 'Available again after the previous request is delivered or rejected.'
                  : 'Removed from available rewards after approval.'}
              </p>
            </fieldset>
          )}
          {initialItem && (
            <fieldset className="assignment-options">
              <legend>Assigned to</legend>
              <strong>
                {kind === 'goal'
                  ? children.find((c) => c.id === selectedChildId)?.display_name
                  : initialItem.shared
                    ? 'Family chore'
                    : initialItem.all_children
                      ? 'All children'
                      : initialItem.assigned_names?.join(', ') || 'Assigned child'}
              </strong>
              <p>
                {kind === 'goal'
                  ? 'Only this child’s reward changes. A pending request keeps its original cost.'
                  : 'Edits apply to every assigned copy. Existing completions and earned rewards are preserved.'}
              </p>
            </fieldset>
          )}
          {kind === 'chore' && !initialItem && (
            <fieldset className="assignment-options">
              <legend>Assign to</legend>
              <label className="toggle-row">
                <input
                  type="radio"
                  name="chore-scope"
                  checked={scope === 'all'}
                  disabled={busy}
                  onChange={() => setScope('all')}
                />{' '}
                All children
              </label>
              <label className="toggle-row">
                <input
                  type="radio"
                  name="chore-scope"
                  checked={scope === 'selected'}
                  disabled={!children.length || busy}
                  onChange={() => setScope('selected')}
                />{' '}
                Specific Child
              </label>
              {scope === 'selected' && (
                <ThemedSelect
                  label="Assign to child"
                  value={childIds[0] || ''}
                  disabled={busy}
                  onChange={(value) => setChildIds(value ? [value] : [])}
                  options={[
                    { value: '', label: 'Choose child' },
                    ...children.map((c) => ({
                      value: c.id,
                      label: c.emoji + ' ' + c.display_name,
                    })),
                  ]}
                />
              )}
              {!bonus && (
                <label className="toggle-row">
                  <input
                    type="radio"
                    name="chore-scope"
                    checked={scope === 'shared'}
                    disabled={busy}
                    onChange={() => setScope('shared')}
                  />{' '}
                  Family chore
                </label>
              )}
              {mixed && (
                <p className="pip-error">
                  Children use different reward currencies. Choose one child or create separate
                  chores for each currency.
                </p>
              )}
            </fieldset>
          )}
          {bonus && (
            <fieldset className="assignment-options bonus-type-options">
              <legend>Bonus type</legend>
              <ThemedSelect
                label="Bonus type"
                value={bonusMode}
                disabled={busy}
                onChange={(value) => {
                  const mode = value as 'manual' | 'daily' | 'weekly';
                  setBonusMode(mode);
                  setRecurrence(mode === 'weekly' ? 'weekly' : 'daily');
                }}
                options={[
                  { value: 'manual', label: 'Manual extra task' },
                  { value: 'daily', label: 'Complete all daily chores' },
                  { value: 'weekly', label: 'Seven-day chore streak' },
                ]}
              />
              <p>
                {bonusMode === 'manual'
                  ? 'Kids can request this after doing the extra task.'
                  : bonusMode === 'daily'
                    ? 'Unlocks when all regular chores due today are approved.'
                    : 'Unlocks after seven consecutive days of approved regular chores, on the chosen weekly due day.'}{' '}
                Parent approval is always required.
              </p>
              {bonusMode === 'manual' && (
                <label>
                  Times per day
                  <input
                    type="number"
                    inputMode="numeric"
                    required
                    min={1}
                    max={5}
                    step={1}
                    value={dailyLimit}
                    onChange={(e) => setDailyLimit(e.target.value)}
                  />
                </label>
              )}
            </fieldset>
          )}
          <label>
            Name
            <input
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            <span>
              {kind === 'chore' ? 'Reward' : 'Cost'} (
              {currencyLabel(currency) === 'stars' ? (
                <img className="pip-star" src={pipIconUrl('star')} alt="stars" />
              ) : (
                currencyLabel(currency)
              )}
              )
            </span>
            <input
              type="number"
              min={currency?.minor_units ? '0.01' : '1'}
              step={currency?.minor_units ? '0.01' : '1'}
              required
              value={points}
              onChange={(e) => setPoints(e.target.value)}
            />
          </label>
          <EmojiChooser
            label="Icon"
            value={icon}
            onChange={setIcon}
            icons={kind === 'chore' ? 'chore' : 'reward'}
            disabled={busy}
          />
          <fieldset className="chore-color-picker">
            <legend>Card color</legend>
            {choreColors.map(([label, value]) => (
              <button
                key={value}
                type="button"
                aria-label={label}
                title={label}
                aria-pressed={color === value}
                style={{ '--swatch': value } as CSSProperties}
                onClick={() => setColor(value)}
              />
            ))}
            <label
              className={choreColors.some(([, value]) => value === color) ? '' : 'is-picked'}
              style={{ '--swatch': color } as CSSProperties}
              title="Any other color"
            >
              <span aria-hidden="true">＋</span>
              <input
                type="color"
                aria-label="Any other color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
            </label>
          </fieldset>
          {kind === 'chore' && (
            <>
              <label>
                Repeats
                <ThemedSelect
                  label="Repeats"
                  value={recurrence}
                  disabled={bonus && bonusMode !== 'manual'}
                  onChange={setRecurrence}
                  options={[
                    { value: 'daily', label: 'Daily' },
                    { value: 'once', label: 'Once' },
                    { value: 'weekly', label: 'Weekly' },
                    { value: 'custom', label: 'Selected weekdays' },
                  ]}
                />
              </label>
              <label>
                Starts on (blank = today)
                <input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
              </label>
              <label>
                Ends on (optional)
                <input
                  type="date"
                  value={endsOn}
                  min={startsOn || undefined}
                  onChange={(e) => setEndsOn(e.target.value)}
                />
              </label>
              {recurrence === 'custom' && (
                <div className="weekday-grid">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
                    <button
                      type="button"
                      aria-pressed={days.includes(i)}
                      key={d}
                      onClick={() =>
                        setDays((old) =>
                          old.includes(i) ? old.filter((x) => x !== i) : [...old, i],
                        )
                      }
                    >
                      {d}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="pip-error">
              {error}
            </p>
          )}
          <AnimatedButton
            className="complete-btn"
            disabled={
              busy ||
              mixed ||
              (!initialItem && (kind === 'goal' || scope === 'selected') && !childIds.length) ||
              (kind === 'chore' && recurrence === 'custom' && !days.length)
            }
          >
            Save {itemLabel}
          </AnimatedButton>
          {kind === 'chore' && !bonus && !initialItem && (
            <button
              type="button"
              className="save-for-later"
              disabled={busy || !name.trim()}
              onClick={async () => {
                setError('');
                const value = toMinor(points, currency);
                if (!Number.isSafeInteger(value) || value <= 0) {
                  setError('Enter a positive reward amount.');
                  return;
                }
                if (!(await onSave({ name, points: value, icon, color, saveOnly: true })))
                  setError('Could not save. See the error on the dashboard.');
              }}
            >
              Save for later
            </button>
          )}
        </form>
      </section>
    </div>
  );
}
function ChildForm({
  mode,
  targetName,
  busy,
  close,
  onSave,
}: {
  mode: 'create' | 'reset';
  targetName?: string;
  busy: boolean;
  close: () => void;
  onSave: (name: string, emoji: string, pictures: string[]) => Promise<boolean>;
}) {
  const [name, setName] = useState(''),
    [emoji, setEmoji] = useState('🌱'),
    [sequence, setSequence] = useState<string[]>([]),
    [confirmSequence, setConfirmSequence] = useState<string[]>([]),
    [error, setError] = useState('');
  return (
    <div className="modal-shade" onClick={close}>
      <section
        className="task-modal scroll-modal"
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'create' ? 'Add child' : 'Reset picture password'}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="close-modal" aria-label="Close" onClick={close}>
          ×
        </button>
        <h2>{mode === 'create' ? 'Add child' : 'Reset picture password for ' + targetName}</h2>
        <form
          className="item-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (mode === 'reset' && sequence.join('|') !== confirmSequence.join('|')) {
              setError('The picture sequences do not match.');
              return;
            }
            if (!(await onSave(name, emoji, sequence)))
              setError('Unable to save. See the dashboard error.');
          }}
        >
          {mode === 'create' && (
            <>
              <label>
                Child display name
                <input
                  value={name}
                  required
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <EmojiChooser
                label="Profile emoji"
                value={emoji}
                onChange={setEmoji}
                required
                disabled={busy}
              />
            </>
          )}
          {mode === 'create' ? (
            <p>Your child will choose their own pictures on their device.</p>
          ) : (
            <>
              {sequence.length < 3 ? (
                <>
                  <strong>Step 1 of 2: pick the password</strong>
                  <PicturePicker key="first" value={sequence} onChange={setSequence} showPictures />
                </>
              ) : (
                <>
                  <strong>Step 2 of 2: pick the same three again</strong>
                  <PicturePicker
                    key="confirm"
                    value={confirmSequence}
                    onChange={setConfirmSequence}
                    showPictures
                  />
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => {
                      setSequence([]);
                      setConfirmSequence([]);
                      setError('');
                    }}
                  >
                    Start over
                  </button>
                </>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="pip-error">
              {error}
            </p>
          )}
          <AnimatedButton
            className="complete-btn"
            disabled={
              busy || (mode === 'reset' && (sequence.length !== 3 || confirmSequence.length !== 3))
            }
          >
            {mode === 'create' ? 'Create child' : 'Save new password'}
          </AnimatedButton>
        </form>
      </section>
    </div>
  );
}
function BalanceChangeRow({
  entry,
  timezone,
  parent = false,
}: {
  entry: BalanceChange;
  timezone: string;
  parent?: boolean;
}) {
  const date = new Date(entry.created_at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone,
  });
  return (
    <div className={'balance-change-row ' + (entry.amount > 0 ? 'is-positive' : 'is-negative')}>
      <span className="balance-change-icon" aria-hidden="true">
        {entry.amount > 0 ? '😊' : '😢'}
      </span>
      <div className="balance-change-info">
        {parent && (
          <small>
            {entry.child_emoji} {entry.child_name}
          </small>
        )}
        <strong className="balance-change-reason">{entry.note || 'Parent adjustment'}</strong>
        <small>{date}</small>
      </div>
      <div className="balance-change-right">
        <strong>{starText(adjustmentAmount(entry))}</strong>
        {!parent && (
          <SpeakButton compact label="Read balance update" text={adjustmentSpeech(entry)} />
        )}
      </div>
    </div>
  );
}
function ChildBalanceUpdates({
  initial,
  timezone,
  previewChildId,
}: {
  initial: BalanceHistoryPage;
  timezone: string;
  previewChildId?: string;
}) {
  const [expanded, setExpanded] = useState(false),
    [older, setOlder] = useState<BalanceChange[]>([]),
    [cursor, setCursor] = useState(initial.nextCursor),
    [loading, setLoading] = useState(false),
    [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function loadMore() {
    if (loading || !cursor) return;
    const ctrl = new AbortController();
    controller.current = ctrl;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ before: cursor });
      if (previewChildId) params.set('previewChild', previewChildId);
      const next = await request<BalanceHistoryPage>(
        '/balance/history?' + params.toString(),
        undefined,
        ctrl.signal,
      );
      if (!ctrl.signal.aborted) {
        setOlder((old) => [...old, ...next.entries.filter((x) => !old.some((o) => o.id === x.id))]);
        setCursor(next.nextCursor);
      }
    } catch (err) {
      if (!ctrl.signal.aborted) setError(msg(err));
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }
  return (
    <div className="pip-motion-anchor">
      <section className="panel balance-update-panel">
        <h2>Balance updates</h2>
        <BalanceChangeRow entry={initial.entries[0]} timezone={timezone} />
        {expanded &&
          older.map((entry) => (
            <BalanceChangeRow key={entry.id} entry={entry} timezone={timezone} />
          ))}
        {expanded && error && (
          <p role="alert" className="pip-error">
            {error}
          </p>
        )}
        <div className="balance-history-actions">
          {!expanded && (initial.nextCursor || older.length > 0) && (
            <button
              type="button"
              className="adjustment-history-button"
              onClick={() => {
                setExpanded(true);
                if (!older.length) void loadMore();
              }}
            >
              Show more
            </button>
          )}
          {expanded && cursor && (
            <button
              type="button"
              className="adjustment-history-button"
              disabled={loading}
              onClick={() => void loadMore()}
            >
              {loading ? 'Loading…' : error ? 'Retry' : 'Load more'}
            </button>
          )}
          {expanded && (
            <button
              type="button"
              className="adjustment-history-button"
              onClick={() => setExpanded(false)}
            >
              Show less
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
function ParentBalanceHistory({
  children,
  timezone,
  close,
}: {
  children: Child[];
  timezone: string;
  close: () => void;
}) {
  const [filter, setFilter] = useState('all');
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') close();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [close]);
  return (
    <div className="modal-shade" onClick={close}>
      <section
        className="task-modal scroll-modal balance-history-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Balance adjustment history"
        onClick={(ev) => ev.stopPropagation()}
      >
        <button type="button" className="close-modal" aria-label="Close history" onClick={close}>
          ×
        </button>
        <h2>Balance history</h2>
        <label>
          View adjustments for
          <ThemedSelect
            label="Filter balance history by child"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All children' },
              ...children.map((c) => ({ value: c.id, label: c.emoji + ' ' + c.display_name })),
            ]}
          />
        </label>
        <BalanceHistoryList key={filter} filter={filter} timezone={timezone} />
      </section>
    </div>
  );
}
function BalanceHistoryList({ filter, timezone }: { filter: string; timezone: string }) {
  const [entries, setEntries] = useState<BalanceChange[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  async function load(before?: string) {
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ child: filter });
      if (before) params.set('before', before);
      const next = await request<BalanceHistoryPage>(
        '/balance/history?' + params.toString(),
        undefined,
        ctrl.signal,
      );
      if (!ctrl.signal.aborted) {
        setEntries((old) =>
          before
            ? [...old, ...next.entries.filter((x) => !old.some((o) => o.id === x.id))]
            : next.entries,
        );
        setCursor(next.nextCursor);
      }
    } catch (err) {
      if (!ctrl.signal.aborted) setError(msg(err));
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    void load();
    return () => controller.current?.abort();
  }, [filter]);
  return (
    <div className="balance-history-list">
      {entries.map((entry) => (
        <BalanceChangeRow key={entry.id} entry={entry} timezone={timezone} parent />
      ))}
      {loading && <p>Loading history…</p>}
      {!loading && !error && !entries.length && <p>No balance adjustments yet.</p>}
      {error && (
        <p role="alert" className="pip-error">
          {error}
        </p>
      )}
      {(cursor || error) && (
        <button
          type="button"
          className="adjustment-history-button"
          disabled={loading}
          onClick={() => void load(cursor || undefined)}
        >
          {error ? 'Retry' : 'Load more'}
        </button>
      )}
    </div>
  );
}
function BalanceAdjustment({
  children,
  currencies,
  busy,
  onSave,
  onHistory,
}: {
  onHistory?: () => void;
  children: Child[];
  currencies: Currency[];
  busy: boolean;
  onSave: (kid: Child, amount: number, note: string, bonus: boolean) => Promise<boolean>;
}) {
  const [childId, setChildId] = useState('');
  const kid = children.find((c) => c.id === childId);
  return (
    <div className="pip-motion-anchor">
      <section className="panel profile-section settings-section balance-adjustment-panel">
        <div className="adjustment-heading">
          <h2>Adjust balance</h2>
          {onHistory && (
            <button
              type="button"
              aria-haspopup="dialog"
              className="adjustment-history-button"
              onClick={onHistory}
            >
              History
            </button>
          )}
        </div>
        <label>
          Choose child
          <ThemedSelect
            label="Child to adjust balance for"
            value={kid?.id || ''}
            disabled={busy || !children.length}
            onChange={setChildId}
            options={[
              { value: '', label: 'Choose child' },
              ...children.map((c) => ({ value: c.id, label: c.emoji + ' ' + c.display_name })),
            ]}
          />
        </label>
        {kid && (
          <BalanceForm
            key={kid.id}
            busy={busy}
            currency={currencies.find((c) => c.id === kid.currency_id)}
            onSave={async (amount, note, bonus) => {
              const ok = await onSave(kid, amount, note, bonus);
              if (ok) setChildId('');
              return ok;
            }}
          />
        )}
      </section>
    </div>
  );
}
function BalanceForm({
  busy,
  currency,
  onSave,
}: {
  busy: boolean;
  currency?: Currency;
  onSave: (amount: number, note: string, bonus: boolean) => Promise<boolean>;
}) {
  const [amount, setAmount] = useState(''),
    [note, setNote] = useState(''),
    [bonus, setBonus] = useState(false);
  return (
    <form
      className="item-form balance-adjustment-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onSave(toMinor(amount, currency), note, bonus)) {
          setAmount('');
          setNote('');
        }
      }}
    >
      <label>
        Amount (negative to subtract)
        <input
          required
          type="number"
          step={currency?.minor_units ? '0.01' : '1'}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <label>
        Reason
        <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <label className="toggle-row">
        <input type="checkbox" checked={bonus} onChange={(e) => setBonus(e.target.checked)} /> Count
        a positive adjustment as a bonus
      </label>
      <AnimatedButton className="add-item" disabled={busy || !Number(amount)}>
        Save adjustment
      </AnimatedButton>
    </form>
  );
}
function CurrencyForm({
  busy,
  onSave,
}: {
  busy: boolean;
  onSave: (name: string, symbol: string, kind: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(''),
    [symbol, setSymbol] = useState(''),
    [kind, setKind] = useState('token');
  return (
    <form
      className="item-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onSave(name, symbol, kind)) {
          setName('');
          setSymbol('');
        }
      }}
    >
      <label>
        Name
        <input
          required
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          placeholder="Stars"
        />
      </label>
      <EmojiChooser
        label="Reward currency symbol"
        value={symbol}
        onChange={setSymbol}
        maxLength={8}
        initialGroup="Currency"
        required
        disabled={busy}
      />
      <label>
        Type
        <ThemedSelect
          label="Type"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'token', label: 'Custom token' },
            { value: 'money', label: 'Money' },
          ]}
        />
      </label>
      <AnimatedButton className="add-item" disabled={busy}>
        Create currency
      </AnimatedButton>
    </form>
  );
}

function ProfileEmoji({
  value,
  busy,
  onSave,
}: {
  value: string;
  busy: boolean;
  onSave: (emoji: string) => Promise<boolean>;
}) {
  const [emoji, setEmoji] = useState(value);
  useEffect(() => setEmoji(value), [value]);
  return (
    <form
      className="item-form"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave(emoji);
      }}
    >
      <EmojiChooser
        label="Profile emoji"
        value={emoji}
        onChange={setEmoji}
        required
        disabled={busy}
      />
      <AnimatedButton className="add-item" disabled={busy || !emoji.trim()}>
        Save emoji
      </AnimatedButton>
    </form>
  );
}
function ChildProfileForm({
  child,
  busy,
  onSave,
}: {
  child: Child;
  busy: boolean;
  onSave: (name: string, emoji: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(child.display_name),
    [emoji, setEmoji] = useState(child.emoji);
  useEffect(() => {
    setName(child.display_name);
    setEmoji(child.emoji);
  }, [child.display_name, child.emoji]);
  return (
    <form
      className="item-form"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave(name, emoji);
      }}
    >
      <label>
        Child name
        <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <EmojiChooser
        label="Profile emoji"
        value={emoji}
        onChange={setEmoji}
        required
        disabled={busy}
      />
      <AnimatedButton className="add-item" disabled={busy}>
        Save child profile
      </AnimatedButton>
    </form>
  );
}
type ParentAccount = {
  id: string;
  display_name: string;
  emoji: string;
  login: string;
  you: boolean;
  removable: boolean;
};
function ParentAccounts({
  busy,
  onSave,
}: {
  busy: boolean;
  onSave: (path: string, body: object) => Promise<boolean>;
}) {
  const [parents, setParents] = useState<ParentAccount[]>([]),
    [loadError, setLoadError] = useState(''),
    [version, setVersion] = useState(0),
    [adding, setAdding] = useState(false),
    [removing, setRemoving] = useState(''),
    [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [temporary, setTemporary] = useState(''),
    [current, setCurrent] = useState('');
  useEffect(() => {
    let stale = false;
    request<{ parents: ParentAccount[] }>('/parents')
      .then((result) => {
        if (stale) return;
        setParents(result.parents);
        setLoadError('');
      })
      .catch((e) => {
        if (!stale) setLoadError(msg(e));
      });
    return () => {
      stale = true;
    };
  }, [version]);
  const close = () => {
    setAdding(false);
    setRemoving('');
    setName('');
    setEmail('');
    setTemporary('');
    setCurrent('');
  };
  const save = async (path: string, body: object) => {
    if (!(await onSave(path, body))) return;
    close();
    setVersion((v) => v + 1);
  };
  const yourPassword = (
    <label>
      Your password
      <input
        type="password"
        required
        autoComplete="current-password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
      />
    </label>
  );
  return (
    <>
      {loadError && <p role="alert">{loadError}</p>}
      <ul className="parent-accounts">
        {parents.map((p) => (
          <li key={p.id}>
            <div className="parent-account-row">
              <span aria-hidden="true">{p.emoji}</span>
              <div>
                <strong>
                  {p.display_name}
                  {p.you ? ' (you)' : ''}
                </strong>
                <small>{p.login}</small>
              </div>
              {p.removable && removing !== p.id && (
                <button
                  type="button"
                  className="parent-account-link"
                  disabled={busy}
                  onClick={() => {
                    close();
                    setRemoving(p.id);
                  }}
                >
                  Remove
                </button>
              )}
            </div>
            {removing === p.id && (
              <form
                className="item-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save('/parents/delete', { parentId: p.id, currentPassword: current });
                }}
              >
                <p>{p.display_name} will be signed out and cannot sign in again.</p>
                {yourPassword}
                <AnimatedButton className="add-item" disabled={busy || !current}>
                  Remove {p.display_name}
                </AnimatedButton>
                <button type="button" className="parent-account-link" onClick={close}>
                  Cancel
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {!adding ? (
        <AnimatedButton
          className="add-item"
          disabled={busy}
          onClick={() => {
            close();
            setAdding(true);
          }}
        >
          Add another parent
        </AnimatedButton>
      ) : (
        <form
          className="item-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save('/parents', {
              name,
              email,
              password: temporary,
              currentPassword: current,
            });
          }}
        >
          <p>
            They get the same access as you. After signing in, they can change the temporary password
            here under Account.
          </p>
          <label>
            Their name
            <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Their email
            <input
              type="email"
              required
              maxLength={254}
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Temporary password (12 or more characters)
            <input
              type="password"
              required
              minLength={12}
              maxLength={256}
              autoComplete="new-password"
              value={temporary}
              onChange={(e) => setTemporary(e.target.value)}
            />
          </label>
          {yourPassword}
          <AnimatedButton
            className="add-item"
            disabled={busy || !name.trim() || !email || temporary.length < 12 || !current}
          >
            Add parent
          </AnimatedButton>
          <button type="button" className="parent-account-link" onClick={close}>
            Cancel
          </button>
        </form>
      )}
    </>
  );
}
function PasswordForm({
  busy,
  onSave,
}: {
  busy: boolean;
  onSave: (current: string, next: string) => Promise<boolean>;
}) {
  const [current, setCurrent] = useState(''),
    [next, setNext] = useState(''),
    [confirm, setConfirm] = useState('');
  return (
    <form
      className="item-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (next === confirm && (await onSave(current, next))) {
          setCurrent('');
          setNext('');
          setConfirm('');
        }
      }}
    >
      <label>
        Current password
        <input
          type="password"
          required
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
      </label>
      <label>
        New password
        <input
          type="password"
          required
          minLength={12}
          maxLength={256}
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
      </label>
      <label>
        Confirm new password
        <input
          type="password"
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
      </label>
      {confirm && confirm !== next && <p>Passwords must match.</p>}
      <AnimatedButton className="add-item" disabled={busy || next !== confirm || next.length < 12}>
        Change password
      </AnimatedButton>
    </form>
  );
}
