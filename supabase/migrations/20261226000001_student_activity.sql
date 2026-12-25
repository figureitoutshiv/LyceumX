begin;

create function public.admin_get_student_activity(
  p_search text default '', p_course_id uuid default null,
  p_type text default '', p_status text default '',
  p_from timestamptz default null, p_to timestamptz default null,
  p_page integer default 0
) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare result jsonb;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_page is null or p_page < 0 or p_page > 100000 then raise exception 'Invalid page'; end if;
  if p_from > p_to then raise exception 'Invalid date range'; end if;
  with activity as (
    select a.id, a.user_id, a.activity_version_id, 'quiz'::text as type,
      a.mode::text as mode, a.status::text as status,
      a.started_at, a.submitted_at, a.updated_at,
      jsonb_array_length(a.question_order) as total,
      (select count(*)::integer from public.quiz_answers x
        where x.attempt_id=a.id and x.selected_option is not null) as answered,
      (select count(*)::integer from public.quiz_answers x
        where x.attempt_id=a.id and x.correct is true) as correct,
      null::text as outcome, null::text as challenge
    from public.quiz_attempts a
    union all
    select s.id,s.user_id,ch.activity_version_id,'debug',s.run_kind::text,s.state::text,
      s.created_at,case when s.state in ('completed','failed') then s.updated_at end,s.updated_at,
      null::integer,null::integer,null::integer,s.outcome,ch.title
    from public.code_submissions s join public.code_challenges ch on ch.id=s.challenge_id
    where s.run_kind='submit'
  ), rows as (
    select a.*, p.display_name,u.email,c.id as course_id,c.title as course_title,
      coalesce(tv.title,t.slug) as topic_title,v.version_no,
      v.state::text as content_state
    from activity a join public.profiles p on p.id=a.user_id and p.role='student'
    join auth.users u on u.id=p.id
    join public.activity_versions v on v.id=a.activity_version_id
    join public.topics t on t.id=v.topic_id
    left join public.topic_versions tv on tv.id=t.live_metadata_version_id
    join public.modules m on m.id=t.module_id join public.courses c on c.id=m.course_id
    where (p_course_id is null or c.id=p_course_id)
      and (coalesce(p_type,'')='' or a.type=p_type)
      and (coalesce(p_status,'')='' or a.status=p_status)
      and (p_from is null or a.started_at>=p_from)
      and (p_to is null or a.started_at<p_to)
      and (coalesce(p_search,'')='' or
        strpos(lower(concat_ws(' ',p.display_name,u.email,tv.title,c.title,a.challenge)),lower(btrim(p_search)))>0)
  )
  select jsonb_build_object(
    'total',(select count(*) from rows),
    'students',(select count(distinct user_id) from rows),
    'submitted_quizzes',(select count(*) from rows where type='quiz' and status='submitted'),
    'python_submissions',(select count(*) from rows where type='debug'),
    'rows',coalesce((select jsonb_agg(to_jsonb(r)) from
      (select * from rows order by started_at desc,id desc limit 25 offset p_page*25) r),'[]'),
    'courses',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title) order by title)
      from public.courses),'[]')
  ) into result;
  return result;
end $$;

create function public.admin_get_student_activity_detail(p_type text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare result jsonb; attempt public.quiz_attempts%rowtype; submission public.code_submissions%rowtype;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if p_type='quiz' then
    select a.* into attempt from public.quiz_attempts a join public.profiles p on p.id=a.user_id
      where a.id=p_id and p.role='student';
    if not found then raise exception 'Attempt unavailable'; end if;
    select jsonb_build_object('questions',coalesce(jsonb_agg(jsonb_build_object(
      'number',ord.position,'question',q.question,'options',q.options,
      'concept',q.concept_tag,'difficulty',q.difficulty,'code',q.code_snippet,
      'selected',a.selected_option,'correct',a.correct,'confidence',a.confidence,
      'expected',k.correct_option,'explanation',k.explanation,
      'flagged',coalesce(a.flagged,false)
    ) order by ord.position),'[]')) into result
    from jsonb_array_elements_text(attempt.question_order) with ordinality ord(id,position)
    join public.mcq_questions q on q.id=ord.id::uuid
    left join public.quiz_answers a on a.attempt_id=attempt.id and a.question_id=q.id
    left join public.mcq_keys k on k.question_id=q.id;
    return result;
  elsif p_type='debug' then
    select s.* into submission from public.code_submissions s join public.profiles p on p.id=s.user_id
      where s.id=p_id and p.role='student' and s.run_kind='submit';
    if not found then raise exception 'Submission unavailable'; end if;
    return jsonb_build_object('code',submission.code,'outcome',submission.outcome,
      'result',submission.result_summary,'concept',(select concept_tag from public.code_challenges where id=submission.challenge_id),
      'events',coalesce((select jsonb_agg(jsonb_build_object('type',event_type,'at',created_at) order by created_at)
        from public.debug_events where user_id=submission.user_id and challenge_id=submission.challenge_id
        and created_at<=submission.created_at),'[]'));
  else raise exception 'Unknown activity type'; end if;
end $$;

revoke all on function public.admin_get_student_activity(text,uuid,text,text,timestamptz,timestamptz,integer) from public,anon;
revoke all on function public.admin_get_student_activity_detail(text,uuid) from public,anon;
grant execute on function public.admin_get_student_activity(text,uuid,text,text,timestamptz,timestamptz,integer) to authenticated;
grant execute on function public.admin_get_student_activity_detail(text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
