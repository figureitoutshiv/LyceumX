-- Reporting uses the current published releases. Historical attempts remain available
-- in the learner's history even when a release has been superseded.
alter table public.review_items add column review_stage integer not null default 0
  check (review_stage between 0 and 3);
create index activity_progress_user_updated_idx on public.activity_progress(user_id,updated_at desc);
create table private.review_schedule_settings (
  singleton boolean primary key default true check (singleton),
  days integer[] not null check (array_ndims(days)=1 and array_length(days,1)=3
    and days[1] between 1 and 365 and days[2] between days[1] and 365 and days[3] between days[2] and 365
    and array_position(days,null) is null)
);
alter table private.review_schedule_settings enable row level security;
insert into private.review_schedule_settings(singleton,days) values(true,array[1,3,7]);
revoke all on private.review_schedule_settings from public,anon,authenticated,service_role;

create function private.reset_review_stage() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.state='due' and new.due_at<=now() then new.review_stage:=0; end if;
  return new;
end $$;
create trigger reset_review_stage before update of state,due_at on public.review_items
  for each row execute function private.reset_review_stage();
revoke all on function private.reset_review_stage() from public,anon,authenticated,service_role;

create function private.step9_require_student() returns uuid
language plpgsql stable security definer set search_path=public as $$
declare learner uuid:=auth.uid();
begin
  if learner is null or not exists(select 1 from public.profiles where id=learner and role='student') then
    raise exception 'Student sign-in required' using errcode='42501';
  end if;
  return learner;
end $$;

create function private.step9_topics()
returns table(topic_id uuid,topic_slug text,title text,course_id uuid,course_slug text,
  course_title text,published_at timestamptz,quiz_count bigint,debug_count bigint,industry_count bigint)
language sql stable security definer set search_path=public as $$
  select t.id,t.slug,tv.title,c.id,c.slug,c.title,max(v.published_at),
    count(v.id) filter(where v.type='quiz'),
    count(v.id) filter(where v.type='debug'),
    count(v.id) filter(where v.type='industry')
  from public.topics t join public.topic_versions tv on tv.id=t.live_metadata_version_id
    join public.modules m on m.id=t.module_id join public.courses c on c.id=m.course_id
    join public.activity_versions v on v.topic_id=t.id and v.state='published'
  where t.status='published' and tv.status='published' and m.status='published' and c.status='published'
  group by t.id,t.slug,tv.title,c.id,c.slug,c.title;
$$;

create function private.get_student_dashboard() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare learner uuid:=private.step9_require_student(); result jsonb;
begin
  with topics as (select * from private.step9_topics()),
  activity as (
    select v.topic_id,v.type,a.updated_at,a.id as attempt_id,'resume_quiz'::text as action,null::uuid as challenge_id
    from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id
    where a.user_id=learner and a.status='in_progress' and v.state='published'
    union all
    select p.topic_id,v.type,p.updated_at,null::uuid,
      case v.type when 'debug' then 'continue_debug' when 'industry' then 'read_case' else 'start_quiz' end,null::uuid
    from public.activity_progress p join public.activity_versions v on v.id=p.activity_version_id
    where p.user_id=learner and v.state='published' and p.state='in_progress'
    union all
    select v.topic_id,v.type,d.updated_at,null::uuid,'continue_debug',c.id
    from public.code_drafts d join public.code_challenges c on c.id=d.challenge_id
      join public.activity_versions v on v.id=c.activity_version_id
    where d.user_id=learner and v.state='published' and not exists(
      select 1 from public.activity_progress p where p.user_id=learner and p.activity_version_id=v.id and p.state='completed')
  ), resume as (
    select to_jsonb(t)||jsonb_build_object('attempt_id',a.attempt_id,'challenge_id',a.challenge_id,'action',a.action,'activity_type',a.type) as item
    from activity a join topics t using(topic_id) order by a.updated_at desc limit 1
  ), completed as (
    select t.topic_id,count(v.id) as total,count(p.activity_version_id) filter(where p.state='completed') as done,
      (bool_or(p.state in ('in_progress','completed')) or exists(select 1 from public.quiz_attempts a
        join public.activity_versions q on q.id=a.activity_version_id where a.user_id=learner and q.topic_id=t.topic_id
          and q.state='published' and a.status='in_progress') or exists(
        select 1 from public.code_drafts d join public.code_challenges c on c.id=d.challenge_id
          join public.activity_versions q on q.id=c.activity_version_id
        where d.user_id=learner and q.topic_id=t.topic_id and q.state='published')) as started
    from topics t join public.activity_versions v on v.topic_id=t.topic_id and v.state='published'
      left join public.activity_progress p on p.activity_version_id=v.id and p.user_id=learner group by t.topic_id
  )
  select jsonb_build_object(
    'display_name',(select display_name from public.profiles where id=learner),
    'resume',(select item from resume),
    'recommended',(select to_jsonb(t) from topics t order by t.course_title,t.title limit 1),
    'due_count',(select count(*) from public.review_items r join public.activity_versions v on v.id=r.source_version_id
      join topics t on t.topic_id=v.topic_id where r.user_id=learner and r.state<>'dismissed'
        and (r.state<>'reviewed' or r.review_stage>0) and r.due_at<=now() and v.state='published'),
    'latest_topics',coalesce((select jsonb_agg(to_jsonb(x) order by x.published_at desc,x.topic_id)
      from (select * from topics order by published_at desc,topic_id limit 5) x),'[]'::jsonb),
    'summary',jsonb_build_object('topics_started',count(*) filter(where started),
      'topics_completed',count(*) filter(where done=total),'topics_available',count(*))
  ) into result from completed;
  return result;
end $$;

create function private.get_student_progress(p_course_id uuid default null,p_from timestamptz default null,p_to timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare learner uuid:=private.step9_require_student(); result jsonb;
begin
  if p_from is not null and p_to is not null and p_from>=p_to then raise exception 'Invalid date range'; end if;
  with topics as (select * from private.step9_topics() where p_course_id is null or course_id=p_course_id),
  current_progress as (
    select t.topic_id,t.course_id,count(v.id) total,
      count(p.activity_version_id) filter(where p.state='completed') done,
      (bool_or(p.state in ('in_progress','completed')) or exists(select 1 from public.quiz_attempts a
        join public.activity_versions q on q.id=a.activity_version_id where a.user_id=learner and q.topic_id=t.topic_id
          and q.state='published' and a.status='in_progress')) started,
      max(p.completed_at) last_completed_at
    from topics t join public.activity_versions v on v.topic_id=t.topic_id and v.state='published'
      left join public.activity_progress p on p.activity_version_id=v.id and p.user_id=learner
    group by t.topic_id,t.course_id
  ), events as (
    select a.id,v.topic_id,'quiz'::text as type,a.submitted_at as at,a.score as correct,
      jsonb_array_length(a.question_order)::numeric as total,a.mode::text as outcome
    from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id join topics t on t.topic_id=v.topic_id
    where a.user_id=learner and a.status='submitted'
    union all
    select s.id,v.topic_id,'debug',s.created_at,null,null,s.outcome
    from public.code_submissions s join public.code_challenges c on c.id=s.challenge_id
      join public.activity_versions v on v.id=c.activity_version_id join topics t on t.topic_id=v.topic_id
    where s.user_id=learner and s.run_kind='submit' and s.state in ('completed','failed')
    union all
    select v.id,v.topic_id,'industry',p.completed_at,null,null,'read'
    from public.activity_progress p join public.activity_versions v on v.id=p.activity_version_id
      join topics t on t.topic_id=v.topic_id where p.user_id=learner and p.state='completed' and v.type='industry'
  ), filtered as (select * from events where (p_from is null or at>=p_from) and (p_to is null or at<p_to)),
  started_topics as (
    select v.topic_id,a.started_at at from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id where a.user_id=learner
    union all select p.topic_id,p.updated_at from public.activity_progress p where p.user_id=learner and p.state<>'not_started'
    union all select v.topic_id,d.updated_at from public.code_drafts d join public.code_challenges c on c.id=d.challenge_id
      join public.activity_versions v on v.id=c.activity_version_id where d.user_id=learner
  ), debug_solves as (
    select s.challenge_id,bool_or(s.outcome='independent_pass') independent,bool_or(s.outcome='assisted_pass') assisted
    from public.code_submissions s join public.code_challenges c on c.id=s.challenge_id
      join public.activity_versions v on v.id=c.activity_version_id join topics t on t.topic_id=v.topic_id
    where s.user_id=learner and s.run_kind='submit' and s.state='completed'
      and (p_from is null or s.created_at>=p_from) and (p_to is null or s.created_at<p_to)
    group by s.challenge_id
  ), concepts as (
    select q.concept_tag as concept,count(*) n,count(*) filter(where b.correct) correct
    from public.quiz_answers b join public.quiz_attempts a on a.id=b.attempt_id
      join public.mcq_questions q on q.id=b.question_id join filtered f on f.id=a.id and f.type='quiz'
    where b.correct is not null group by q.concept_tag
  ), courses as (
    select c.id,c.title,count(p.topic_id) topics,count(p.topic_id) filter(where p.started) started,
      count(p.topic_id) filter(where p.done=p.total) completed
    from public.courses c join current_progress p on p.course_id=c.id group by c.id,c.title
  )
  select jsonb_build_object(
    'topics_started',(select count(distinct s.topic_id) from started_topics s join topics t using(topic_id)
      where (p_from is null or s.at>=p_from) and (p_to is null or s.at<p_to)),
    'topics_completed',(select count(*) from current_progress where done=total
      and (p_from is null or last_completed_at>=p_from) and (p_to is null or last_completed_at<p_to)),
    'quiz_attempts',(select count(*) from filtered where type='quiz'),
    'independent_debug_solves',(select count(*) from debug_solves where independent),
    'assisted_debug_solves',(select count(*) from debug_solves where assisted and not coalesce(independent,false)),
    'case_studies_read',(select count(*) from filtered where type='industry'),
    'courses',coalesce((select jsonb_agg(to_jsonb(c) order by c.title) from courses c),'[]'::jsonb),
    'course_options',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title) order by c.title)
      from public.courses c where exists(select 1 from private.step9_topics() t where t.course_id=c.id)),'[]'::jsonb),
    'concepts',coalesce((select jsonb_agg(to_jsonb(c) order by c.concept) from concepts c),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.at desc) from
      (select f.*,t.title,t.course_slug,t.topic_slug from filtered f join topics t using(topic_id) order by f.at desc limit 50) h),'[]'::jsonb)
  ) into result;
  return result;
end $$;

create function private.get_review_queue(p_course_id uuid default null,p_concept text default null,p_activity_type public.review_source default null)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare learner uuid:=private.step9_require_student(); result jsonb;
begin
  with items as (
    select r.id,r.source_type,case when r.source_type='debug' and r.reason='assisted_pass' then 'hint_used'
      when r.source_type='debug' and r.reason in ('failed','timeout','error') then 'failed_debug'
      else r.reason end as reason,r.due_at,r.state,r.review_stage,r.source_version_id,
      r.question_id,r.challenge_id,t.topic_id,t.topic_slug,t.title,t.course_id,t.course_slug,t.course_title,
      coalesce(q.concept_tag,c.concept_tag) as concept,coalesce(q.question,c.title) as label,
      coalesce(a.updated_at,(select max(s.updated_at) from public.code_submissions s where s.user_id=learner and s.challenge_id=r.challenge_id)) as last_attempted_at
    from public.review_items r join public.activity_versions v on v.id=r.source_version_id and v.state='published'
      join private.step9_topics() t on t.topic_id=v.topic_id
      left join public.mcq_questions q on q.id=r.question_id left join public.code_challenges c on c.id=r.challenge_id
      left join public.quiz_attempts a on a.id=r.last_attempt_id and a.user_id=learner
    where r.user_id=learner and r.state<>'dismissed' and (r.state<>'reviewed' or r.review_stage>0)
      and (p_course_id is null or t.course_id=p_course_id)
      and (p_concept is null or coalesce(q.concept_tag,c.concept_tag)=p_concept)
      and (p_activity_type is null or r.source_type=p_activity_type)
  )
  select jsonb_build_object(
    'due_now',coalesce(jsonb_agg(to_jsonb(i) order by i.due_at) filter(where i.due_at<=now()),'[]'::jsonb),
    'upcoming',coalesce(jsonb_agg(to_jsonb(i) order by i.due_at) filter(where i.due_at>now()),'[]'::jsonb),
    'courses',coalesce((select jsonb_agg(jsonb_build_object('id',x.course_id,'title',x.course_title) order by x.course_title)
      from (select distinct course_id,course_title from private.step9_topics()) x),'[]'::jsonb),
    'concepts',coalesce((select jsonb_agg(x.concept order by x.concept) from (select distinct concept from items where concept is not null) x),'[]'::jsonb)
  ) into result from items i;
  return result;
end $$;

create function private.act_on_review_item(p_item_id uuid,p_action text,p_snooze_days integer default 3)
returns jsonb language plpgsql security definer set search_path=public as $$
declare learner uuid:=private.step9_require_student(); item public.review_items%rowtype;
  intervals integer[]; next_stage integer;
begin
  select * into item from public.review_items where id=p_item_id and user_id=learner for update;
  if not found or item.state='dismissed' then raise exception 'Review item unavailable' using errcode='42501'; end if;
  if p_action='dismiss' then
    update public.review_items set state='dismissed',updated_at=now() where id=item.id;
  elsif p_action='snooze' then
    if p_snooze_days is null or p_snooze_days not between 1 and 30 then raise exception 'Snooze must be 1–30 days'; end if;
    update public.review_items set state='snoozed',due_at=now()+make_interval(days=>p_snooze_days),updated_at=now() where id=item.id;
  elsif p_action='mark_reviewed' then
    if item.state='reviewed' and item.due_at>now() then
      return jsonb_build_object('id',item.id,'state',item.state,'due_at',item.due_at,'review_stage',item.review_stage);
    end if;
    select days into strict intervals from private.review_schedule_settings where singleton;
    next_stage:=least(item.review_stage+1,3);
    update public.review_items set state='reviewed',review_stage=next_stage,
      due_at=now()+make_interval(days=>intervals[next_stage]),updated_at=now() where id=item.id;
  else raise exception 'Unknown review action'; end if;
  select * into item from public.review_items where id=p_item_id;
  return jsonb_build_object('id',item.id,'state',item.state,'due_at',item.due_at,'review_stage',item.review_stage);
end $$;

create function private.admin_get_content_analytics(p_course_id uuid default null,p_topic_id uuid default null,
  p_version_no integer default null,p_from timestamptz default null,p_to timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare result jsonb;
begin
  if not coalesce(public.is_admin(),false) then raise exception 'Admin access required' using errcode='42501'; end if;
  if p_from is not null and p_to is not null and p_from>=p_to then raise exception 'Invalid date range'; end if;
  if p_version_no is not null and p_version_no<1 then raise exception 'Invalid version'; end if;
  with versions as (
    select v.id,v.topic_id,v.type,v.version_no,t.slug,tv.title,c.id course_id,c.title course_title
    from public.activity_versions v join public.topics t on t.id=v.topic_id
      join public.modules m on m.id=t.module_id join public.courses c on c.id=m.course_id
      left join public.topic_versions tv on tv.id=t.live_metadata_version_id
  ), selected as (
    select * from versions where (p_course_id is null or course_id=p_course_id)
      and (p_topic_id is null or topic_id=p_topic_id) and (p_version_no is null or version_no=p_version_no)
  ), quizzes as (
    select a.id from public.quiz_attempts a join selected v on v.id=a.activity_version_id
      join public.profiles u on u.id=a.user_id and u.role='student'
    where a.status='submitted' and (p_from is null or a.submitted_at>=p_from) and (p_to is null or a.submitted_at<p_to)
  ), answers as (
    select q.concept_tag concept,b.correct from quizzes a join public.quiz_answers b on b.attempt_id=a.id
      join public.mcq_questions q on q.id=b.question_id where b.correct is not null
  ), concepts as (
    select concept,count(*) n,count(*) filter(where correct) correct,count(*) filter(where not correct) missed
    from answers group by concept
  ), debug as (
    select s.id,s.challenge_id,s.outcome,c.title,v.topic_id,
      exists(select 1 from public.debug_events e where e.user_id=s.user_id and e.challenge_id=s.challenge_id
        and e.event_type='hint' and e.created_at<=s.created_at) as hint_used
    from public.code_submissions s join public.code_challenges c on c.id=s.challenge_id
      join selected v on v.id=c.activity_version_id join public.profiles u on u.id=s.user_id and u.role='student'
    where s.run_kind='submit' and s.state in ('completed','failed')
      and (p_from is null or s.created_at>=p_from) and (p_to is null or s.created_at<p_to)
  ), challenges as (
    select challenge_id,title,topic_id,count(*) n,count(*) filter(where outcome='independent_pass') independent,
      count(*) filter(where outcome='assisted_pass') assisted,count(*) filter(where hint_used) hints,
      count(*) filter(where outcome is distinct from 'independent_pass' and outcome is distinct from 'assisted_pass') other,
      count(*)<5 insufficient_data
    from debug group by challenge_id,title,topic_id
  )
  select jsonb_build_object(
    'quiz_attempts',(select count(*) from quizzes),
    'quiz',jsonb_build_object('n',(select count(*) from answers),'correct',(select count(*) from answers where correct),
      'insufficient_data',(select count(*)<5 from answers)),
    'debug',jsonb_build_object('n',(select count(*) from debug),
      'independent',(select count(*) from debug where outcome='independent_pass'),
      'hints',(select count(*) from debug where hint_used),'insufficient_data',(select count(*)<5 from debug)),
    'concepts',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('insufficient_data',c.n<5) order by c.missed desc,c.concept)
      from concepts c),'[]'::jsonb),
    'challenges',coalesce((select jsonb_agg(to_jsonb(c) order by c.title) from challenges c),'[]'::jsonb),
    'courses',coalesce((select jsonb_agg(to_jsonb(c) order by c.title) from
      (select distinct course_id id,course_title title from versions) c),'[]'::jsonb),
    'topics',coalesce((select jsonb_agg(to_jsonb(t) order by t.title) from
      (select distinct topic_id id,course_id,title from versions) t),'[]'::jsonb),
    'versions',coalesce((select jsonb_agg(x.version_no order by x.version_no) from
      (select distinct version_no from versions where (p_course_id is null or course_id=p_course_id)
        and (p_topic_id is null or topic_id=p_topic_id)) x),'[]'::jsonb)
  ) into result;
  return result;
end $$;

-- Expose invoker wrappers, keeping SECURITY DEFINER implementations outside the API schema.
create function public.get_student_dashboard() returns jsonb language sql stable security invoker set search_path=public
  as $$ select private.get_student_dashboard() $$;
create function public.get_student_progress(p_course_id uuid default null,p_from timestamptz default null,p_to timestamptz default null)
  returns jsonb language sql stable security invoker set search_path=public
  as $$ select private.get_student_progress(p_course_id,p_from,p_to) $$;
create function public.get_review_queue(p_course_id uuid default null,p_concept text default null,p_activity_type public.review_source default null)
  returns jsonb language sql stable security invoker set search_path=public
  as $$ select private.get_review_queue(p_course_id,p_concept,p_activity_type) $$;
create function public.act_on_review_item(p_item_id uuid,p_action text,p_snooze_days integer default 3)
  returns jsonb language sql security invoker set search_path=public
  as $$ select private.act_on_review_item(p_item_id,p_action,p_snooze_days) $$;
create function public.admin_get_content_analytics(p_course_id uuid default null,p_topic_id uuid default null,
  p_version_no integer default null,p_from timestamptz default null,p_to timestamptz default null)
  returns jsonb language sql stable security invoker set search_path=public
  as $$ select private.admin_get_content_analytics(p_course_id,p_topic_id,p_version_no,p_from,p_to) $$;

do $$
declare signature text; ns text;
begin
  foreach signature in array array['get_student_dashboard()','get_student_progress(uuid,timestamptz,timestamptz)',
    'get_review_queue(uuid,text,public.review_source)','act_on_review_item(uuid,text,integer)',
    'admin_get_content_analytics(uuid,uuid,integer,timestamptz,timestamptz)'] loop
    foreach ns in array array['public','private'] loop
      execute format('revoke all on function %I.%s from public,anon,authenticated,service_role',ns,signature);
      execute format('grant execute on function %I.%s to authenticated',ns,signature);
    end loop;
  end loop;
end $$;
revoke all on function private.step9_require_student(),private.step9_topics() from public,anon,authenticated,service_role;
