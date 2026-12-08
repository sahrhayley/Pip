-- Lets a parent remove a chore from the "From past chores" list.
-- Additive only: completions, rewards and history are untouched.
ALTER TABLE public.chores
ADD COLUMN IF NOT EXISTS past_hidden boolean NOT NULL DEFAULT false;
