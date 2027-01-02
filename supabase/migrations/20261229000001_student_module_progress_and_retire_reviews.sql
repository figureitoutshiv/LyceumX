begin;

-- Keep historical review rows readable for existing data, but prevent new
-- reminders from being stored by legacy quiz/debug RPCs.
create or replace function private.skip_new_review_items()
returns trigger language plpgsql set search_path=public as $$
begin
  return null;
end $$;
drop trigger if exists skip_new_review_items on public.review_items;
create trigger skip_new_review_items before insert on public.review_items
for each row execute function private.skip_new_review_items();

create or replace function private.student_overview_without_review(p_data jsonb)
returns jsonb language sql stable set search_path=public as $$
  select jsonb_set(
    p_data || jsonb_build_object('due_count',0),
    '{task}',
    case when p_data->'task'->>'kind'='review' then
      case when p_data->'latest_topics'->0 is not null then
        jsonb_build_object('kind','topic','topic_id',p_data->'latest_topics'->0->>'topic_id',
          'title',p_data->'latest_topics'->0->>'title','reason','Continue learning this topic.',
          'path','/topics/'||(p_data->'latest_topics'->0->>'topic_id'))
      else 'null'::jsonb end
    else coalesce(p_data->'task','null'::jsonb) end
  )
$$;
create or replace function public.get_student_overview(p_timezone text)
returns jsonb language sql stable security invoker set search_path=public as $$
  select private.student_overview_without_review(private.get_student_overview(p_timezone))
$$;

create or replace function private.get_student_course_modules(p_course_id uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare learner uuid:=private.step9_require_student(); result jsonb;
begin
  if not exists (select 1 from private.step9_topics() t where t.course_id=p_course_id) then
    raise exception 'Enrolled course unavailable' using errcode='42501';
  end if;
  with topics as (select s.*,t.module_id,m.title module_title from private.step9_topics() s
    join public.topics t on t.id=s.topic_id join public.modules m on m.id=t.module_id
    where s.course_id=p_course_id),
  evidence as (
    select t.topic_id,t.module_id,t.module_title,t.title,
      (select count(*) from public.activity_versions v where v.topic_id=t.topic_id and v.state='published') activity_total,
      (select count(*) from public.activity_progress p join public.activity_versions v on v.id=p.activity_version_id
        where p.user_id=learner and v.topic_id=t.topic_id and v.state='published' and p.state='completed') activity_done,
      (select count(*) from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id
        where a.user_id=learner and v.topic_id=t.topic_id and a.status='submitted') quiz_attempts,
      (select coalesce(sum(jsonb_array_length(a.question_order)),0) from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id
        where a.user_id=learner and v.topic_id=t.topic_id and a.status='submitted') quiz_questions,
      (select coalesce(sum(a.score),0) from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id
        where a.user_id=learner and v.topic_id=t.topic_id and a.status='submitted') quiz_correct,
      (select count(*) from public.code_submissions s join public.code_challenges c on c.id=s.challenge_id join public.activity_versions v on v.id=c.activity_version_id
        where s.user_id=learner and v.topic_id=t.topic_id and s.run_kind='submit' and s.state='completed') debug_passes,
      greatest(coalesce((select max(a.updated_at) from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id where a.user_id=learner and v.topic_id=t.topic_id),'-infinity'),
        coalesce((select max(s.created_at) from public.code_submissions s join public.code_challenges c on c.id=s.challenge_id join public.activity_versions v on v.id=c.activity_version_id where s.user_id=learner and v.topic_id=t.topic_id),'-infinity'),
        coalesce((select max(p.updated_at) from public.activity_progress p join public.activity_versions v on v.id=p.activity_version_id where p.user_id=learner and v.topic_id=t.topic_id),'-infinity')) last_activity
    from topics t
  ), modules as (
    select e.module_id,e.module_title,count(*) topic_count,
      count(*) filter(where e.activity_total>0 and e.activity_done=e.activity_total) completed,
      coalesce(sum(e.quiz_attempts),0) quiz_attempts,coalesce(sum(e.quiz_questions),0) quiz_questions,
      coalesce(sum(e.quiz_correct),0) quiz_correct,coalesce(sum(e.debug_passes),0) debug_passes,
      jsonb_agg(jsonb_build_object('topic_id',e.topic_id,'title',e.title,'completed',e.activity_total>0 and e.activity_done=e.activity_total,
        'started',e.last_activity>'-infinity'::timestamptz,'quiz_attempts',e.quiz_attempts,'quiz_questions',e.quiz_questions,
        'quiz_correct',e.quiz_correct,'debug_passes',e.debug_passes,'last_activity',nullif(e.last_activity,'-infinity')) order by e.title) topics
    from evidence e group by e.module_id,e.module_title
  )
  select coalesce(jsonb_agg(jsonb_build_object('module_id',m.module_id,'title',m.module_title,'topics',m.topic_count,
    'completed',m.completed,'quiz_attempts',m.quiz_attempts,'quiz_questions',m.quiz_questions,'quiz_correct',m.quiz_correct,
    'debug_passes',m.debug_passes,'topic_details',m.topics) order by m.module_title),'[]'::jsonb)
  into result from modules m;
  return result;
end $$;

revoke all on function private.get_student_course_modules(uuid) from public,anon;
grant execute on function private.get_student_course_modules(uuid) to authenticated;
create or replace function public.get_student_course_modules(p_course_id uuid)
returns jsonb language sql stable security invoker set search_path=public as $$
  select private.get_student_course_modules(p_course_id)
$$;
revoke all on function public.get_student_course_modules(uuid) from public,anon;
grant execute on function public.get_student_course_modules(uuid) to authenticated;
commit;
notify pgrst,'reload schema';
