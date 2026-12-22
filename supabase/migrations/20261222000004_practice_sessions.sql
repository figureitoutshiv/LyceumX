-- Step 05: short practice sessions and honest confidence semantics.
begin;

-- An omitted confidence choice is unknown, not low. Only an explicit low
-- choice creates a low-confidence review item. Historical answers keep their
-- stored confidence values.
create or replace function private.grade_quiz_answer(p_attempt_id uuid,p_question_id uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare attempt public.quiz_attempts%rowtype; answer public.quiz_answers%rowtype; key_row public.mcq_keys%rowtype; reason text;
begin
  select * into attempt from public.quiz_attempts where id=p_attempt_id;
  select k.* into key_row from public.mcq_keys k join public.mcq_questions q on q.id=k.question_id
  where k.question_id=p_question_id and q.activity_version_id=attempt.activity_version_id and attempt.question_order ? p_question_id::text;
  if not found then raise exception 'Question key missing'; end if;
  insert into public.quiz_answers(attempt_id,question_id) values(p_attempt_id,p_question_id) on conflict do nothing;
  update public.quiz_answers set correct=coalesce(case when jsonb_typeof(key_row.correct_option)='array'
    then selected_option @> key_row.correct_option and selected_option <@ key_row.correct_option
    else selected_option=key_row.correct_option end,false), committed_at=now()
    where attempt_id=p_attempt_id and question_id=p_question_id and committed_at is null returning * into answer;
  if not found then
    select * into answer from public.quiz_answers where attempt_id=p_attempt_id and question_id=p_question_id;
    return jsonb_build_object('correct',answer.correct,'correct_option',key_row.correct_option,'explanation',key_row.explanation,'misconception',key_row.misconception);
  end if;
  reason := case when not answer.correct and answer.confidence='high' then 'confident_wrong' when not answer.correct then 'incorrect' when answer.confidence='low' then 'low_confidence' end;
  if reason is not null then
    insert into public.review_items(user_id,source_type,source_version_id,question_id,reason,last_attempt_id)
    values(attempt.user_id,'quiz',attempt.activity_version_id,p_question_id,reason,p_attempt_id)
    on conflict(user_id,source_version_id,question_id) where question_id is not null do update set reason=excluded.reason,last_attempt_id=excluded.last_attempt_id,state='due',due_at=now();
  end if;
  return jsonb_build_object('correct',answer.correct,'correct_option',key_row.correct_option,'explanation',key_row.explanation,'misconception',key_row.misconception);
end $$;

-- A short session is a normal practice attempt with a saved, concept-balanced
-- question set. The set lives in question_order, so resume returns the same IDs.
create function private.start_practice_session(p_topic_id uuid,p_length integer,p_attempt_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); version uuid; assigned jsonb; attempt public.quiz_attempts%rowtype;
begin
  if owner_id is null then raise exception 'Sign in for practice sessions' using errcode='42501'; end if;
  if p_length is null or p_length < 1 or p_length > 50 then raise exception 'Practice length must be between 1 and 50'; end if;
  perform 1 from public.profiles where id=owner_id for update;
  if not found then raise exception 'Profile unavailable'; end if;
  if p_attempt_id is not null then return private.start_quiz_attempt(p_topic_id,'practice',p_attempt_id,false); end if;
  -- One active attempt per learner and topic: resume its saved set rather than replacing it.
  select a.* into attempt from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id
    where a.user_id=owner_id and v.topic_id=p_topic_id and a.status='in_progress' order by a.started_at desc limit 1;
  if attempt.id is not null then return private.start_quiz_attempt(p_topic_id,'practice',attempt.id,false); end if;
  perform 1 from public.topics where id=p_topic_id for share;
  select id into version from public.activity_versions where topic_id=p_topic_id and type='quiz' and state='published' and private.is_public_activity(id);
  if version is null then raise exception 'Published quiz unavailable'; end if;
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

create function public.start_practice_session(p_topic_id uuid,p_length integer,p_attempt_id uuid default null) returns jsonb
language sql security invoker set search_path=public as $$ select private.start_practice_session(p_topic_id,p_length,p_attempt_id) $$;

do $$ declare signature text; ns text; begin
  foreach signature in array array['start_practice_session(uuid,integer,uuid)'] loop
    foreach ns in array array['public','private'] loop
      execute format('revoke all on function %I.%s from public,anon,authenticated,service_role',ns,signature);
      execute format('grant execute on function %I.%s to authenticated',ns,signature);
    end loop;
  end loop;
end $$;

commit;
notify pgrst,'reload schema';
