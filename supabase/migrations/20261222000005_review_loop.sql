-- Step 06: a focused review loop.
-- Review items keep their identity and source version; the new screen loads the
-- exact question or challenge, and a retry is a normal one-question attempt.
begin;

create function private.get_review_item_detail(p_item_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare learner uuid:=private.step9_require_student(); item public.review_items%rowtype;
  v public.activity_versions%rowtype; q public.mcq_questions%rowtype; c public.code_challenges%rowtype;
  prev public.quiz_answers%rowtype; sub public.code_submissions%rowtype; topic jsonb;
begin
  select * into item from public.review_items where id=p_item_id and user_id=learner;
  if not found then raise exception 'Review item unavailable' using errcode='42501'; end if;
  select * into v from public.activity_versions where id=item.source_version_id;
  select jsonb_build_object('topic_id',t.topic_id,'topic_slug',t.topic_slug,'course_slug',t.course_slug,'course_id',t.course_id,'title',t.title)
    into topic from private.step9_topics() t where t.topic_id=v.topic_id;
  if topic is null then raise exception 'Review item unavailable' using errcode='42501'; end if;
  if item.question_id is not null then
    select * into q from public.mcq_questions where id=item.question_id;
    select a.* into prev from public.quiz_answers a join public.quiz_attempts at on at.id=a.attempt_id
      where at.user_id=learner and a.question_id=item.question_id order by a.updated_at desc limit 1;
  else
    select * into c from public.code_challenges where id=item.challenge_id;
    select * into sub from public.code_submissions where user_id=learner and challenge_id=item.challenge_id order by created_at desc limit 1;
  end if;
  -- No answer key or reference solution is returned here; the retry explains the result.
  return jsonb_build_object(
    'item',jsonb_build_object('id',item.id,'source_type',item.source_type,'reason',item.reason,'state',item.state,
      'due_at',item.due_at,'review_stage',item.review_stage,'source_version_id',item.source_version_id),
    'topic',topic,
    'release_published',v.state='published',
    'question',case when q.id is null then null else jsonb_build_object('id',q.id,'question',q.question,'options',q.options,
      'concept_tag',q.concept_tag,'difficulty',q.difficulty,'question_type',q.question_type,'code_snippet',q.code_snippet) end,
    'previous_answer',case when prev.attempt_id is null then null else jsonb_build_object('selected_option',prev.selected_option,
      'correct',prev.correct,'confidence',prev.confidence,'committed_at',prev.committed_at) end,
    'challenge',case when c.id is null then null else jsonb_build_object('id',c.id,'title',c.title,'description',c.description,
      'starter_code',c.starter_code,'concept_tag',c.concept_tag,'difficulty',c.difficulty) end,
    'previous_submission',case when sub.id is null then null else jsonb_build_object('outcome',sub.outcome,'state',sub.state,
      'created_at',sub.created_at) end);
end $$;

create function private.submit_review_retry(p_item_id uuid,p_selected_option jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare learner uuid:=private.step9_require_student(); item public.review_items%rowtype;
  v public.activity_versions%rowtype; q public.mcq_questions%rowtype; key_row public.mcq_keys%rowtype;
  attempt public.quiz_attempts%rowtype; feedback jsonb; next_stage int; intervals integer[]; prior_stage int;
begin
  select * into item from public.review_items where id=p_item_id and user_id=learner for update;
  if not found or item.state='dismissed' then raise exception 'Review item unavailable' using errcode='42501'; end if;
  if item.question_id is null then raise exception 'Open the debugging lab to retry this challenge'; end if;
  select * into v from public.activity_versions where id=item.source_version_id;
  if v.state<>'published' or not private.is_public_activity(v.id) then
    raise exception 'This release was replaced. Review the current topic instead.';
  end if;
  select * into q from public.mcq_questions where id=item.question_id and activity_version_id=v.id;
  select * into key_row from public.mcq_keys where question_id=item.question_id;
  if q.id is null or key_row.question_id is null then raise exception 'Review question unavailable' using errcode='42501'; end if;
  if p_selected_option is null or p_selected_option='null'::jsonb then raise exception 'Select an answer first'; end if;
  if q.question_type='single_choice' then
    if jsonb_typeof(p_selected_option)<>'number' or p_selected_option::text !~ '^[0-9]+$'
      or p_selected_option::text::int>=jsonb_array_length(q.options) then raise exception 'Invalid answer'; end if;
  else
    if jsonb_typeof(p_selected_option)<>'array' or jsonb_array_length(p_selected_option)=0 then raise exception 'Invalid answer'; end if;
    if exists(select 1 from jsonb_array_elements(p_selected_option) x
      where jsonb_typeof(x)<>'number' or x::text !~ '^[0-9]+$' or x::text::int>=jsonb_array_length(q.options)) then raise exception 'Invalid answer'; end if;
  end if;
  prior_stage:=item.review_stage;
  insert into public.quiz_attempts(user_id,activity_version_id,mode,question_order,timed)
    values(learner,v.id,'practice',jsonb_build_array(item.question_id),false) returning * into attempt;
  perform private.save_quiz_answer(attempt.id,item.question_id,p_selected_option,null,false);
  feedback:=private.grade_quiz_answer(attempt.id,item.question_id);
  perform private.submit_quiz_attempt(attempt.id);
  -- Grading reopens the item (and can reset the stage); advance from the reviewed stage.
  select days into strict intervals from private.review_schedule_settings where singleton;
  select * into item from public.review_items where id=p_item_id;
  next_stage:=least(prior_stage+1,3);
  update public.review_items set state='reviewed',review_stage=next_stage,
    due_at=now()+make_interval(days=>intervals[next_stage]),updated_at=now() where id=item.id returning * into item;
  return feedback||jsonb_build_object('attempt_id',attempt.id,
    'review',jsonb_build_object('id',item.id,'state',item.state,'due_at',item.due_at,'review_stage',item.review_stage));
end $$;

create function public.get_review_item_detail(p_item_id uuid) returns jsonb
language sql stable security invoker set search_path=public as $$ select private.get_review_item_detail(p_item_id) $$;
create function public.submit_review_retry(p_item_id uuid,p_selected_option jsonb) returns jsonb
language sql security invoker set search_path=public as $$ select private.submit_review_retry(p_item_id,p_selected_option) $$;

do $$ declare signature text; ns text; begin
  foreach signature in array array['get_review_item_detail(uuid)','submit_review_retry(uuid,jsonb)'] loop
    foreach ns in array array['public','private'] loop
      execute format('revoke all on function %I.%s from public,anon,authenticated,service_role',ns,signature);
      execute format('grant execute on function %I.%s to authenticated',ns,signature);
    end loop;
  end loop;
end $$;

commit;
notify pgrst,'reload schema';
