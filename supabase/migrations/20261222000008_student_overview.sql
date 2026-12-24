begin;

-- Keep the first recorded read even if the learner unmarks it or the release is removed.
create table private.case_study_first_reads (
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_version_id uuid not null,
  read_at timestamptz not null,
  primary key (user_id, activity_version_id)
);
revoke all on private.case_study_first_reads from public, anon, authenticated;

create function private.record_case_study_first_read() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.state = 'completed' and new.completed_at is not null and exists (
    select 1 from public.activity_versions v where v.id = new.activity_version_id and v.type = 'industry'
  ) then
    insert into private.case_study_first_reads values (new.user_id, new.activity_version_id, new.completed_at)
    on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function private.record_case_study_first_read() from public, anon, authenticated;

create trigger record_case_study_first_read
after insert or update of state, completed_at on public.activity_progress
for each row execute function private.record_case_study_first_read();

insert into private.case_study_first_reads
select p.user_id, p.activity_version_id, p.completed_at
from public.activity_progress p join public.activity_versions v on v.id = p.activity_version_id
where v.type = 'industry' and p.state = 'completed' and p.completed_at is not null
on conflict do nothing;

create function private.get_student_overview(p_timezone text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with learner as (
    select private.step9_require_student() as id,
      coalesce((select name from pg_catalog.pg_timezone_names where name = p_timezone), 'UTC') as zone
  ), clock as (
    select id, zone, (now() at time zone zone)::date as today from learner
  ), dashboard as (
    select private.get_student_dashboard() as data
  ), study_events as (
    select a.submitted_at as happened_at from public.quiz_attempts a join learner l on l.id = a.user_id
    where a.status = 'submitted' and exists (
      select 1 from public.quiz_answers b where b.attempt_id = a.id
        and b.selected_option is not null and b.selected_option not in ('null'::jsonb, '[]'::jsonb)
    )
    union all
    select s.completed_at from public.code_submissions s join learner l on l.id = s.user_id
    where s.run_kind = 'submit' and s.state = 'completed'
      and s.outcome in ('independent_pass', 'assisted_pass', 'solution_reviewed', 'failed')
    union all
    select r.read_at from private.case_study_first_reads r join learner l on l.id = r.user_id
  ), study_dates as (
    select distinct (e.happened_at at time zone c.zone)::date as day from study_events e cross join clock c
    where e.happened_at <= now()
  ), target as (
    select c.*, exists(select 1 from study_dates d where d.day = c.today) as done from clock c
  ), streak_days as (
    select d.day, row_number() over (order by d.day desc)::int as position
    from study_dates d cross join target t where d.day <= t.today - (case when t.done then 0 else 1 end)
  ), topics as (
    select * from private.step9_topics()
  ), releases as (
    select t.*, v.id as version_id, v.type
    from topics t join public.activity_versions v on v.topic_id = t.topic_id and v.state = 'published'
  ), attempts as (
    select a.* from public.quiz_attempts a join learner l on l.id = a.user_id
  ), progress as (
    select p.* from public.activity_progress p join learner l on l.id = p.user_id
  ), drafts as (
    select d.*, q.activity_version_id
    from public.code_drafts d join learner l on l.id = d.user_id
    join public.code_challenges q on q.id = d.challenge_id
  ), activity_targets as (
    select r.*, case r.type when 'quiz' then 0 when 'industry' then 1 else 2 end as activity_order,
      (select q.id from public.code_challenges q where q.activity_version_id = r.version_id order by q.external_id, q.id limit 1) as challenge_id
    from releases r
    where (r.type = 'quiz' and exists (select 1 from public.mcq_questions q where q.activity_version_id = r.version_id))
       or (r.type = 'debug' and exists (select 1 from public.code_challenges q where q.activity_version_id = r.version_id))
       or (r.type = 'industry' and exists (select 1 from public.case_studies s where s.activity_version_id = r.version_id) and not exists (
         select 1 from private.case_study_first_reads f join learner l on l.id = f.user_id where f.activity_version_id = r.version_id
       ))
  ), resume_candidates as (
    select r.topic_id, r.title, 'resume_quiz' as kind, 'You have an unfinished quiz.' as reason,
      '/topics/' || r.topic_id || '/quiz/run/' || a.id as path, a.updated_at, a.id
    from releases r join attempts a on a.activity_version_id = r.version_id and a.status = 'in_progress'
    union all
    select r.topic_id, r.title, 'resume_debug', 'You have a saved debugging draft.',
      '/learn/' || r.course_slug || '/' || r.topic_slug || '/debug?challenge=' || d.challenge_id, d.updated_at, d.challenge_id
    from releases r join drafts d on d.activity_version_id = r.version_id
    where not exists (
      select 1 from public.code_submissions s join learner l on l.id = s.user_id
      where s.challenge_id = d.challenge_id and s.run_kind = 'submit' and s.state = 'completed'
        and s.outcome in ('independent_pass', 'assisted_pass', 'solution_reviewed')
    )
    union all
    select r.topic_id, r.title, 'resume_case', 'You have an unfinished case study.',
      '/topics/' || r.topic_id || '/case', p.updated_at, r.version_id
    from activity_targets r join progress p on p.activity_version_id = r.version_id
    where r.type = 'industry' and p.state = 'in_progress'
  ), resume as (
    select topic_id, title, kind, reason, path
    from resume_candidates order by updated_at desc, id, kind limit 1
  ), due_review as (
    select r.topic_id, r.title, 'review' as kind, 'This review is due.' as reason,
      case when i.source_type = 'quiz' then '/review/' || i.id
        else '/learn/' || r.course_slug || '/' || r.topic_slug || '/debug?challenge=' || i.challenge_id end as path
    from public.review_items i join learner l on l.id = i.user_id
    join releases r on r.version_id = i.source_version_id
    where i.due_at <= now() and i.state <> 'dismissed' and (i.state <> 'reviewed' or i.review_stage > 0)
      and ((i.source_type = 'quiz' and exists(select 1 from public.mcq_keys k where k.question_id = i.question_id))
        or (i.source_type = 'debug' and i.challenge_id is not null))
    order by i.due_at, i.id limit 1
  ), concept_gap as (
    select r.topic_id, r.title, 'practice' as kind, format('You missed %s answers on %s.', count(*), q.concept_tag) as reason,
      null::text as path
    from attempts a join public.quiz_answers b on b.attempt_id = a.id
    join public.mcq_questions q on q.id = b.question_id join releases r on r.version_id = q.activity_version_id
    where a.status = 'submitted' and b.correct = false
    group by r.topic_id, r.title, q.concept_tag
    having count(*) >= 2
    order by count(*) desc, max(a.submitted_at) desc, r.topic_id, q.concept_tag limit 1
  ), topic_choices as (
    select r.*,
      not exists (select 1 from attempts a join public.activity_versions v on v.id = a.activity_version_id where v.topic_id = r.topic_id)
      and not exists (select 1 from progress p where p.topic_id = r.topic_id and p.state <> 'not_started')
      and not exists (select 1 from drafts d join public.activity_versions v on v.id = d.activity_version_id where v.topic_id = r.topic_id)
      and not exists (
        select 1 from private.case_study_first_reads f join learner l on l.id = f.user_id
        join public.activity_versions v on v.id = f.activity_version_id where v.topic_id = r.topic_id
      ) as unstarted
    from activity_targets r
  ), next_activity as (
    select topic_id, title, case type when 'quiz' then 'practice' when 'industry' then 'case' else 'debug' end as kind,
      case when unstarted then 'This is the next available topic in your library.'
        when type = 'industry' then 'You have a case study left to read.' else 'Revisit a topic with more practice.' end as reason,
      case when type = 'industry' then '/topics/' || topic_id || '/case'
        when type = 'debug' then '/learn/' || course_slug || '/' || topic_slug || '/debug?challenge=' || challenge_id end as path
    from topic_choices order by unstarted desc, course_title, title, topic_id, activity_order, version_id limit 1
  ), task as (
    select 1 as priority, * from resume
    union all select 2, * from due_review
    union all select 3, * from concept_gap
    union all select 4, * from next_activity
  )
  select dashboard.data || jsonb_build_object(
    'study_date', t.today,
    'next_midnight', (t.today + 1)::timestamp at time zone t.zone,
    'studied_today', t.done,
    'streak_days', (select count(*) from streak_days d where d.day = t.today - d.position + (case when t.done then 1 else 0 end)),
    'study_week', (select jsonb_agg(jsonb_build_object('date', t.today + n, 'studied', exists (
        select 1 from study_dates d where d.day = t.today + n
      )) order by n) from generate_series(-6, 0) as n),
    'task', (select to_jsonb(chosen) from (select topic_id, title, kind, reason, path from task order by priority limit 1) chosen)
  ) from dashboard cross join target t
$$;

create function public.get_student_overview(p_timezone text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.get_student_overview(p_timezone)
$$;

revoke all on function private.get_student_overview(text), public.get_student_overview(text) from public, anon, authenticated, service_role;
grant execute on function private.get_student_overview(text), public.get_student_overview(text) to authenticated;

create or replace function private.start_practice_session(p_topic_id uuid,p_length integer,p_attempt_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); version uuid; assigned jsonb; attempt public.quiz_attempts%rowtype;
begin
  if owner_id is null then raise exception 'Sign in for practice sessions' using errcode='42501'; end if;
  if p_length is null or p_length < 1 or p_length > 50 then raise exception 'Practice length must be between 1 and 50'; end if;
  perform 1 from public.profiles where id=owner_id for update;
  if not found then raise exception 'Profile unavailable'; end if;
  if p_attempt_id is not null then return private.start_quiz_attempt(p_topic_id,'practice',p_attempt_id,false); end if;
  perform 1 from public.topics where id=p_topic_id for share;
  select id into version from public.activity_versions where topic_id=p_topic_id and type='quiz' and state='published' and private.is_public_activity(id);
  if version is null then raise exception 'Published quiz unavailable'; end if;
  -- Implicit starts can reuse a current attempt. Explicit historical resume still uses its saved version.
  select a.* into attempt from public.quiz_attempts a
    where a.user_id=owner_id and a.activity_version_id=version and a.status='in_progress'
    order by a.started_at desc,a.id limit 1;
  if attempt.id is not null then return private.start_quiz_attempt(p_topic_id,'practice',attempt.id,false); end if;
  -- First round visits every concept once, easiest item first, then later rounds.
  select coalesce(jsonb_agg(id),'[]') into assigned from (
    select id from (
      select q.id,row_number() over(partition by q.concept_tag order by
        case q.difficulty when 'Easy' then 1 when 'Intermediate' then 2 else 3 end,
        q.external_id) as concept_round
      from public.mcq_questions q where q.activity_version_id=version
    ) ranked order by concept_round, id limit p_length
  ) picked;
  if jsonb_array_length(assigned)=0 then raise exception 'Quiz contains no questions'; end if;
  insert into public.quiz_attempts(user_id,activity_version_id,mode,question_order,timed)
    values(owner_id,version,'practice',assigned,false) returning * into attempt;
  return private.start_quiz_attempt(p_topic_id,'practice',attempt.id,false);
end $$;

commit;
notify pgrst, 'reload schema';
