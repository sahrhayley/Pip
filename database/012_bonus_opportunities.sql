-- Optional bonus opportunities use the existing assignment, completion and reward ledger.
ALTER TABLE public.chores
ADD COLUMN IF NOT EXISTS bonus_mode text NOT NULL DEFAULT 'none' CHECK (
  bonus_mode IN ('none', 'manual', 'daily', 'weekly')
);

-- A qualifying day contains at least one scheduled regular chore; all must be approved.
-- Weekly means seven consecutive qualifying days ending on the bonus occurrence.
CREATE OR REPLACE FUNCTION public.pip_bonus_ready (
  p_family uuid,
  p_child uuid,
  p_currency uuid,
  p_day date,
  p_mode text
) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT CASE WHEN p_mode IN ('none','manual') THEN true
 ELSE NOT EXISTS (
  SELECT 1 FROM generate_series(0,CASE WHEN p_mode='weekly' THEN 6 ELSE 0 END) AS offsets(n)
  CROSS JOIN LATERAL (
   SELECT count(*) AS due, count(*) FILTER (WHERE EXISTS (
    SELECT 1 FROM public.chore_completions x
    WHERE x.family_id=p_family AND x.occurrence_date=p_day-offsets.n AND x.status='approved'
     AND (x.assignment_id=a.id OR (coalesce(rule.shared,false) AND x.shared_chore_id=c.id))
   )) AS done
   FROM public.chore_assignments a JOIN public.chores c ON c.id=a.chore_id AND c.family_id=a.family_id
   LEFT JOIN public.family_chore_rules rule ON rule.chore_id=c.id AND rule.family_id=c.family_id
   WHERE a.family_id=p_family AND a.child_id=p_child AND a.active AND c.active AND c.bonus_mode='none' AND c.currency_id=p_currency
    AND a.starts_on<=p_day-offsets.n AND (a.ends_on IS NULL OR a.ends_on>=p_day-offsets.n)
    AND (a.recurrence='daily' OR a.recurrence='once' AND a.starts_on=p_day-offsets.n
     OR a.recurrence='weekly' AND extract(dow from a.starts_on)=extract(dow from p_day-offsets.n)
     OR a.recurrence='custom' AND EXISTS (SELECT 1 FROM public.chore_schedule_days d WHERE d.assignment_id=a.id AND d.weekday=extract(dow from p_day-offsets.n)))
  ) counts WHERE counts.due=0 OR counts.due<>counts.done
 ) END
$$;
