-- The reward each child is saving for, picked by the child on their Home screen.
-- Additive only: nobody has a pick until they make one, and no other data changes.
ALTER TABLE public.children ADD COLUMN IF NOT EXISTS saving_for_goal_id uuid;
