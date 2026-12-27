-- Add an owner-only, timezone-aware study week summary for the student overview.
-- Keep this RPC self-contained so it can apply even when the private schema is absent.
begin;

create function public.get_student_study_week(p_timezone text default 'UTC') returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare
  learner uuid:=auth.uid();
  local_today date;
  week_start date;
  streak_anchor date;
  streak_days integer:=0;
  result jsonb;
begin
  if learner is null or not exists(
    select 1 from public.profiles where id=learner and role='student'
  ) then
    raise exception 'Student account required' using errcode='42501';
  end if;
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) then
    raise exception 'Invalid timezone';
  end if;

  local_today := (now() at time zone p_timezone)::date;
  week_start := local_today - (extract(isodow from local_today)::integer - 1);

  with activity_at as (
    select a.committed_at as at
    from public.quiz_answers a
    join public.quiz_attempts q on q.id=a.attempt_id
    where q.user_id=learner and a.committed_at is not null
    union all
    select s.created_at
    from public.code_submissions s
    where s.user_id=learner and s.run_kind='submit' and s.state in ('completed','failed')
    union all
    select p.completed_at
    from public.activity_progress p
    where p.user_id=learner and p.state='completed' and p.completed_at is not null
  ), activity_days as (
    select distinct (a.at at time zone p_timezone)::date as day
    from activity_at a
    where a.at >= (local_today - 366)::timestamp at time zone p_timezone
  ), active_week as (
    select coalesce(jsonb_agg(to_char(day,'YYYY-MM-DD') order by day),'[]'::jsonb) as days
    from activity_days where day>=week_start and day<=local_today
  )
  select case
    when exists(select 1 from activity_days where day=local_today) then local_today
    when exists(select 1 from activity_days where day=local_today-1) then local_today-1
    else null
  end,
  jsonb_build_object('today',to_char(local_today,'YYYY-MM-DD'),
    'week_start',to_char(week_start,'YYYY-MM-DD'),'active_dates',active_week.days)
  into streak_anchor,result
  from active_week;

  if streak_anchor is not null then
    with recursive activity_at as (
      select a.committed_at as at
      from public.quiz_answers a join public.quiz_attempts q on q.id=a.attempt_id
      where q.user_id=learner and a.committed_at is not null
      union all
      select s.created_at from public.code_submissions s
      where s.user_id=learner and s.run_kind='submit' and s.state in ('completed','failed')
      union all
      select p.completed_at from public.activity_progress p
      where p.user_id=learner and p.state='completed' and p.completed_at is not null
    ), activity_days as (
      select distinct (a.at at time zone p_timezone)::date as day from activity_at a
      where a.at >= (local_today - 366)::timestamp at time zone p_timezone
    ), streak(day,n) as (
      select streak_anchor,1
      union all
      select s.day-1,s.n+1 from streak s
      where s.n<366 and exists(select 1 from activity_days d where d.day=s.day-1)
    )
    select max(n) into streak_days from streak;
  end if;

  return result || jsonb_build_object('streak_days',streak_days);
end $$;

revoke all on function public.get_student_study_week(text) from public,anon,service_role;
grant execute on function public.get_student_study_week(text) to authenticated;

commit;
notify pgrst,'reload schema';
