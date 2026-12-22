-- Step 07: transparent recommendations and evidence separate from completion.
begin;

create or replace function private.get_student_dashboard() returns jsonb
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
  ), due as (
    select v.topic_id,count(*) n from public.review_items r join public.activity_versions v on v.id=r.source_version_id
    where r.user_id=learner and r.state<>'dismissed' and (r.state<>'reviewed' or r.review_stage>0)
      and r.due_at<=now() and v.state='published' group by v.topic_id
  ), concept_gap as (
    select q.concept_tag as concept,count(*) filter(where not b.correct) misses,count(*) n,
      (array_agg(v.topic_id order by a.submitted_at desc))[1] topic_id
    from public.quiz_answers b join public.quiz_attempts a on a.id=b.attempt_id and a.user_id=learner and a.status='submitted'
      join public.mcq_questions q on q.id=b.question_id
      join public.activity_versions v on v.id=q.activity_version_id and v.state='published'
    where b.correct is not null group by q.concept_tag
    having count(*) filter(where not b.correct)>=2 order by misses desc limit 1
  ), next_topic as (
    select t.* from topics t where not exists(
      select 1 from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id
        where a.user_id=learner and v.topic_id=t.topic_id
      union all
      select 1 from public.activity_progress p join public.activity_versions v on v.id=p.activity_version_id
        where p.user_id=learner and v.topic_id=t.topic_id
    ) order by t.course_title,t.title limit 1
  ), actions as (
    select 0 priority,'resume' kind,
      case r.item->>'activity_type' when 'quiz' then 'Unfinished quiz attempt' when 'debug' then 'Unfinished debugging lab'
        when 'industry' then 'Unfinished case study' else 'Unfinished activity' end reason,
      (r.item->>'topic_id')::uuid topic_id,r.item->>'course_slug' course_slug,r.item->>'topic_slug' topic_slug,
      r.item->>'title' topic_title,
      case when r.item->>'action'='resume_quiz' then '/topics/'||(r.item->>'topic_id')||'/quiz/run/'||(r.item->>'attempt_id')
        when r.item->>'action'='continue_debug' then '/learn/'||(r.item->>'course_slug')||'/'||(r.item->>'topic_slug')||'/debug'
          ||coalesce('?challenge='||(r.item->>'challenge_id'),'')
        else '/topics/'||(r.item->>'topic_id') end path
    from resume r
    union all
    select * from (select 1,'due_reviews',format('%s review item%s due now',d.n,case when d.n=1 then '' else 's' end),
      t.topic_id,t.course_slug,t.topic_slug,t.title,'/review'::text
      from due d join topics t using(topic_id) order by d.n desc limit 1) x
    union all
    select * from (select 2,'concept_errors',format('%s missed answers on %s',g.misses,g.concept),
      t.topic_id,t.course_slug,t.topic_slug,t.title,'/topics/'||t.topic_id
      from concept_gap g join topics t on t.topic_id=g.topic_id) x
    union all
    select * from (select 3,'next_topic','Next published topic in your course',
      t.topic_id,t.course_slug,t.topic_slug,t.title,'/topics/'||t.topic_id from next_topic t) x
    union all
    select * from (select 4,'start_here','Start with a published topic',
      t.topic_id,t.course_slug,t.topic_slug,t.title,'/topics/'||t.topic_id from topics t order by t.course_title,t.title limit 1) x
  )
  select jsonb_build_object(
    'display_name',(select display_name from public.profiles where id=learner),
    'resume',(select item from resume),
    'next_action',(select jsonb_build_object('kind',a.kind,'reason',a.reason,'topic_id',a.topic_id,'topic_title',a.topic_title,
      'course_slug',a.course_slug,'topic_slug',a.topic_slug,'path',a.path) from actions a order by a.priority limit 1),
    'recommended',(select to_jsonb(t) from actions a join topics t using(topic_id) order by a.priority limit 1),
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

create or replace function private.get_student_progress(p_course_id uuid default null,p_from timestamptz default null,p_to timestamptz default null)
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
  ), reviewed as (
    select count(distinct e.challenge_id) n from public.debug_events e join public.code_challenges c on c.id=e.challenge_id
      join public.activity_versions v on v.id=c.activity_version_id join topics t on t.topic_id=v.topic_id
    where e.user_id=learner and e.event_type='reveal'
      and (p_from is null or e.created_at>=p_from) and (p_to is null or e.created_at<p_to)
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
    'quiz',(select jsonb_build_object('attempts',count(*),'correct',coalesce(sum(correct),0),
        'questions_answered',coalesce(sum(total),0)) from filtered where type='quiz'),
    'independent_debug_solves',(select count(*) from debug_solves where independent),
    'assisted_debug_solves',(select count(*) from debug_solves where assisted and not coalesce(independent,false)),
    'solutions_reviewed',(select n from reviewed),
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

commit;
notify pgrst,'reload schema';
