-- Step 04: graded feedback for the guest quiz sample.
-- Stateless and read-only: it grades one of the first three questions of the
-- published quiz and never returns the rest of the bank, drafts, or writes rows.
begin;

create function private.grade_guest_sample(p_topic_id uuid,p_question_id uuid,p_selected_option jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare version uuid; question public.mcq_questions%rowtype; answer_key public.mcq_keys%rowtype;
  sample_position int; correct boolean;
begin
  select id into version from public.activity_versions
    where topic_id=p_topic_id and type='quiz' and state='published' and private.is_public_activity(id);
  if version is null then raise exception 'Published quiz unavailable'; end if;
  -- The guest sample is exactly the first three questions by external_id, as start_quiz_attempt assigns them.
  select ord into sample_position from
    (select id,row_number() over(order by external_id) ord from public.mcq_questions where activity_version_id=version) ranked
    where id=p_question_id;
  if sample_position is null or sample_position>3 then
    raise exception 'Question is not part of the guest sample' using errcode='42501';
  end if;
  select * into question from public.mcq_questions where id=p_question_id and activity_version_id=version;
  select * into answer_key from public.mcq_keys where question_id=p_question_id;
  if question.id is null or answer_key.question_id is null then
    raise exception 'Question is not part of the guest sample' using errcode='42501';
  end if;
  if p_selected_option is null or p_selected_option='null'::jsonb then raise exception 'Select an answer first'; end if;
  if question.question_type='single_choice' then
    if jsonb_typeof(p_selected_option)<>'number' or p_selected_option::text !~ '^[0-9]+$'
      or p_selected_option::text::int>=jsonb_array_length(question.options) then raise exception 'Invalid answer'; end if;
    correct:=p_selected_option=answer_key.correct_option;
  else
    if jsonb_typeof(p_selected_option)<>'array' or jsonb_array_length(p_selected_option)=0 then raise exception 'Invalid answer'; end if;
    if exists(select 1 from jsonb_array_elements(p_selected_option) x
      where jsonb_typeof(x)<>'number' or x::text !~ '^[0-9]+$' or x::text::int>=jsonb_array_length(question.options)) then raise exception 'Invalid answer'; end if;
    correct:=(select array_agg(distinct x::text::int order by x::text::int) from jsonb_array_elements(p_selected_option) x)
      =(select array_agg(distinct x::text::int order by x::text::int) from jsonb_array_elements(answer_key.correct_option) x);
  end if;
  return jsonb_build_object('question_id',question.id,'correct',correct,'correct_option',answer_key.correct_option,
    'explanation',answer_key.explanation,'misconception',answer_key.misconception,'concept_tag',question.concept_tag);
end $$;

create function public.grade_guest_sample(p_topic_id uuid,p_question_id uuid,p_selected_option jsonb) returns jsonb
language sql stable security invoker set search_path=public as $$ select private.grade_guest_sample(p_topic_id,p_question_id,p_selected_option) $$;

do $$ declare signature text; ns text; begin
  foreach signature in array array['grade_guest_sample(uuid,uuid,jsonb)'] loop
    foreach ns in array array['public','private'] loop
      execute format('revoke all on function %I.%s from public,anon,authenticated,service_role',ns,signature);
      execute format('grant execute on function %I.%s to anon,authenticated',ns,signature);
    end loop;
  end loop;
end $$;

commit;
notify pgrst,'reload schema';
