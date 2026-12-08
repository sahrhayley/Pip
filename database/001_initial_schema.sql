-- Initial Pip schema. Server-side authorization and transaction services required before app access.
BEGIN;

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  timezone text not null default 'America/New_York',
  created_at timestamptz not null default now()
);

alter table public.families enable row level security;

revoke all on public.families
from
  public;

create table public.parents (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  auth_subject text not null unique,
  display_name text not null,
  created_at timestamptz not null default now(),
  unique (family_id, id)
);

alter table public.parents enable row level security;

revoke all on public.parents
from
  public;

create table public.children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  auth_subject text unique,
  display_name text not null check (length(trim(display_name)) > 0),
  emoji text not null default '🌱',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (family_id, id)
);

alter table public.children enable row level security;

revoke all on public.children
from
  public;

create table public.currencies (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  name text not null,
  symbol text not null,
  kind text not null check (kind in ('money', 'token')),
  minor_units smallint not null default 0 check (minor_units between 0 and 2),
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, name)
);

alter table public.currencies enable row level security;

revoke all on public.currencies
from
  public;

create table public.media (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  object_key text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  created_at timestamptz not null default now(),
  unique (family_id, id)
);

alter table public.media enable row level security;

revoke all on public.media
from
  public;

create table public.child_settings (
  family_id uuid not null references public.families (id),
  child_id uuid primary key,
  currency_id uuid not null,
  require_chore_approval boolean not null default true,
  require_redemption_approval boolean not null default true,
  foreign key (family_id, child_id) references public.children (family_id, id),
  foreign key (family_id, currency_id) references public.currencies (family_id, id)
);

alter table public.child_settings enable row level security;

revoke all on public.child_settings
from
  public;

create table public.chores (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  title text not null,
  description text,
  emoji text,
  media_id uuid,
  currency_id uuid not null,
  reward_amount bigint not null check (reward_amount >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, media_id) references public.media (family_id, id),
  foreign key (family_id, currency_id) references public.currencies (family_id, id)
);

alter table public.chores enable row level security;

revoke all on public.chores
from
  public;

create table public.chore_assignments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  chore_id uuid not null,
  child_id uuid not null,
  recurrence text not null check (
    recurrence in ('once', 'daily', 'weekly', 'custom')
  ),
  starts_on date not null,
  ends_on date check (ends_on >= starts_on),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, id, child_id),
  foreign key (family_id, chore_id) references public.chores (family_id, id),
  foreign key (family_id, child_id) references public.children (family_id, id)
);

alter table public.chore_assignments enable row level security;

revoke all on public.chore_assignments
from
  public;

create table public.chore_schedule_days (
  family_id uuid not null references public.families (id),
  assignment_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  primary key (assignment_id, weekday),
  foreign key (family_id, assignment_id) references public.chore_assignments (family_id, id)
);

alter table public.chore_schedule_days enable row level security;

revoke all on public.chore_schedule_days
from
  public;

create table public.chore_completions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  assignment_id uuid not null,
  child_id uuid not null,
  occurrence_date date not null,
  currency_id uuid not null,
  reward_amount bigint not null check (reward_amount >= 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, id, child_id, currency_id),
  unique (assignment_id, occurrence_date),
  foreign key (family_id, assignment_id, child_id) references public.chore_assignments (family_id, id, child_id),
  foreign key (family_id, currency_id) references public.currencies (family_id, id),
  foreign key (family_id, approved_by) references public.parents (family_id, id)
);

alter table public.chore_completions enable row level security;

revoke all on public.chore_completions
from
  public;

create table public.prizes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  title text not null,
  description text,
  emoji text,
  media_id uuid,
  currency_id uuid not null,
  cost bigint not null check (cost > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, currency_id) references public.currencies (family_id, id),
  foreign key (family_id, media_id) references public.media (family_id, id)
);

alter table public.prizes enable row level security;

revoke all on public.prizes
from
  public;

create table public.redemptions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  child_id uuid not null,
  prize_id uuid not null,
  currency_id uuid not null,
  cost bigint not null check (cost > 0),
  status text not null default 'pending' check (
    status in (
      'pending',
      'approved',
      'rejected',
      'fulfilled',
      'cancelled'
    )
  ),
  reviewed_by uuid,
  reviewed_at timestamptz,
  fulfilled_at timestamptz,
  request_key uuid not null unique,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, id, child_id, currency_id),
  foreign key (family_id, child_id) references public.children (family_id, id),
  foreign key (family_id, prize_id) references public.prizes (family_id, id),
  foreign key (family_id, currency_id) references public.currencies (family_id, id),
  foreign key (family_id, reviewed_by) references public.parents (family_id, id)
);

alter table public.redemptions enable row level security;

revoke all on public.redemptions
from
  public;

create table public.reward_transactions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  child_id uuid not null,
  currency_id uuid not null,
  amount bigint not null check (amount <> 0),
  kind text not null check (
    kind in (
      'chore',
      'redemption',
      'bonus',
      'adjustment',
      'payout',
      'refund'
    )
  ),
  completion_id uuid unique,
  redemption_id uuid,
  parent_id uuid,
  note text,
  request_key uuid not null unique,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, child_id) references public.children (family_id, id),
  foreign key (family_id, currency_id) references public.currencies (family_id, id),
  foreign key (family_id, parent_id) references public.parents (family_id, id),
  foreign key (family_id, completion_id, child_id, currency_id) references public.chore_completions (family_id, id, child_id, currency_id),
  foreign key (family_id, redemption_id, child_id, currency_id) references public.redemptions (family_id, id, child_id, currency_id),
  check (
    (
      kind = 'chore'
      and amount > 0
      and completion_id is not null
      and redemption_id is null
    )
    or (
      kind = 'redemption'
      and amount < 0
      and redemption_id is not null
      and completion_id is null
    )
    or (
      kind = 'refund'
      and amount > 0
      and redemption_id is not null
      and completion_id is null
    )
    or (
      kind = 'bonus'
      and amount > 0
      and completion_id is null
      and redemption_id is null
    )
    or (
      kind = 'payout'
      and amount < 0
      and completion_id is null
      and redemption_id is null
    )
    or (
      kind = 'adjustment'
      and completion_id is null
      and redemption_id is null
    )
  )
);

alter table public.reward_transactions enable row level security;

revoke all on public.reward_transactions
from
  public;

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  child_id uuid not null,
  prize_id uuid not null,
  status text not null default 'active' check (status in ('active', 'achieved', 'archived')),
  created_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, child_id) references public.children (family_id, id),
  foreign key (family_id, prize_id) references public.prizes (family_id, id)
);

alter table public.goals enable row level security;

revoke all on public.goals
from
  public;

create table public.squishy_catalog (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  title text not null,
  design_key text not null,
  color text,
  rarity text not null default 'common' check (
    rarity in ('common', 'uncommon', 'rare', 'legendary')
  ),
  media_id uuid,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, media_id) references public.media (family_id, id)
);

alter table public.squishy_catalog enable row level security;

revoke all on public.squishy_catalog
from
  public;

create table public.shelves (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  child_id uuid not null,
  title text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, id, child_id),
  foreign key (family_id, child_id) references public.children (family_id, id)
);

alter table public.shelves enable row level security;

revoke all on public.shelves
from
  public;

create table public.squishy_transactions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  child_id uuid not null,
  catalog_id uuid not null,
  kind text not null check (kind in ('gift', 'game', 'adjustment')),
  quantity integer not null check (quantity > 0),
  parent_id uuid,
  note text,
  request_key uuid not null unique,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (family_id, id, child_id, catalog_id),
  foreign key (family_id, child_id) references public.children (family_id, id),
  foreign key (family_id, catalog_id) references public.squishy_catalog (family_id, id),
  foreign key (family_id, parent_id) references public.parents (family_id, id)
);

alter table public.squishy_transactions enable row level security;

revoke all on public.squishy_transactions
from
  public;

create table public.squishy_inventory (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  child_id uuid not null,
  catalog_id uuid not null,
  transaction_id uuid not null,
  item_number integer not null check (item_number > 0),
  shelf_id uuid,
  shelf_position integer check (shelf_position >= 0),
  created_at timestamptz not null default now(),
  unique (family_id, id),
  unique (transaction_id, item_number),
  unique (shelf_id, shelf_position),
  check ((shelf_id is null) = (shelf_position is null)),
  foreign key (family_id, transaction_id, child_id, catalog_id) references public.squishy_transactions (family_id, id, child_id, catalog_id),
  foreign key (family_id, shelf_id, child_id) references public.shelves (family_id, id, child_id)
);

alter table public.squishy_inventory enable row level security;

revoke all on public.squishy_inventory
from
  public;

create table public.game_progress (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  child_id uuid not null,
  game_key text not null,
  level integer not null default 1 check (level > 0),
  score bigint not null default 0 check (score >= 0),
  high_score bigint not null default 0 check (high_score >= 0),
  updated_at timestamptz not null default now(),
  unique (family_id, id),
  unique (child_id, game_key),
  foreign key (family_id, child_id) references public.children (family_id, id)
);

alter table public.game_progress enable row level security;

revoke all on public.game_progress
from
  public;

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id),
  parent_id uuid,
  child_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  note text,
  created_at timestamptz not null default now(),
  foreign key (family_id, parent_id) references public.parents (family_id, id),
  foreign key (family_id, child_id) references public.children (family_id, id)
);

alter table public.audit_log enable row level security;

revoke all on public.audit_log
from
  public;

create unique index reward_one_redemption_charge on public.reward_transactions (redemption_id)
where
  kind = 'redemption';

create unique index reward_one_redemption_refund on public.reward_transactions (redemption_id)
where
  kind = 'refund';

create index reward_child_currency_idx on public.reward_transactions (child_id, currency_id, created_at);

create index completion_child_date_idx on public.chore_completions (child_id, occurrence_date);

create index assignments_child_idx on public.chore_assignments (child_id);

create index redemptions_child_idx on public.redemptions (child_id, status);

create index inventory_child_idx on public.squishy_inventory (child_id);

create view public.reward_balances
with
  (security_invoker = true) as
select
  family_id,
  child_id,
  currency_id,
  sum(amount)::bigint as balance,
  coalesce(
    sum(amount) filter (
      where
        kind in ('chore', 'bonus')
    ),
    0
  )::bigint as lifetime_earned
from
  public.reward_transactions
group by
  family_id,
  child_id,
  currency_id;

revoke all on public.reward_balances
from
  public;

COMMIT;
