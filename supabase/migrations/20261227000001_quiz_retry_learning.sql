-- Keep first-answer scoring intact and record later practice retries separately.
begin;

create table public.quiz_answer_retries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.mcq_questions(id) on delete cascade,
  retry_no integer not null check (retry_no > 0),
  selected_option jsonb not null check (jsonb_typeof(selected_option) in ('number','array')),
  confidence text check (confidence is null or confidence in ('low','medium','high')),
  correct boolean not null,
  created_at timestamptz not null default now(),
  unique (attempt_id,question_id,retry_no)
);
create index quiz_answer_retries_user_created_idx on public.quiz_answer_retries(user_id,created_at desc);
create index quiz_answer_retries_attempt_question_idx on public.quiz_answer_retries(attempt_id,question_id,retry_no desc);
alter table public.quiz_answer_retries enable row level security;
revoke all on public.quiz_answer_retries from public,anon,authenticated,service_role;

create function public.retry_practice_answer(
  p_attempt_id uuid,p_question_id uuid,p_selected_option jsonb,p_confidence text default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  owner_id uuid:=auth.uid();
  attempt public.quiz_attempts%rowtype;
  question public.mcq_questions%rowtype;
  first_answer public.quiz_answers%rowtype;
  key_row public.mcq_keys%rowtype;
  selection jsonb:=p_selected_option;
  previous_retry jsonb;
  retry_number integer;
  is_correct boolean;
begin
  if owner_id is null then raise exception 'Sign in to save a retry' using errcode='42501'; end if;
  select * into attempt from public.quiz_attempts
    where id=p_attempt_id and user_id=owner_id for update;
  if not found then raise exception 'Attempt unavailable' using errcode='42501'; end if;
  if attempt.mode<>'practice' or attempt.status<>'in_progress'
    or not (attempt.question_order ? p_question_id::text) then
    raise exception 'Practice question unavailable';
  end if;
  select * into question from public.mcq_questions
    where id=p_question_id and activity_version_id=attempt.activity_version_id;
  if not found then raise exception 'Question unavailable'; end if;
  select * into first_answer from public.quiz_answers
    where attempt_id=attempt.id and question_id=p_question_id;
  if not found or first_answer.committed_at is null or first_answer.correct is distinct from false then
    raise exception 'Only an incorrect checked answer can be retried';
  end if;
  if p_confidence is not null and p_confidence not in ('low','medium','high') then
    raise exception 'Invalid confidence';
  end if;
  if selection is null or jsonb_typeof(selection) not in ('number','array') then
    raise exception 'Select an answer first';
  end if;
  if question.question_type='single_choice' then
    if jsonb_typeof(selection)<>'number' or selection::text !~ '^(0|[1-9][0-9]*)$'
      or (selection::text)::numeric>=jsonb_array_length(question.options) then
      raise exception 'Invalid answer selection';
    end if;
  else
    if jsonb_typeof(selection)<>'array' or jsonb_array_length(selection)=0
      or exists(select 1 from jsonb_array_elements(selection) as element(value)
        where jsonb_typeof(value)<>'number' or value::text !~ '^(0|[1-9][0-9]*)$'
          or (value::text)::numeric>=jsonb_array_length(question.options)) then
      raise exception 'Invalid answer selection';
    end if;
    select jsonb_agg(item order by item) into selection
    from (select distinct parsed.value as item from jsonb_array_elements(selection) as parsed(value)) normalized;
  end if;
  select selected_option into previous_retry from public.quiz_answer_retries
    where attempt_id=attempt.id and question_id=p_question_id order by retry_no desc limit 1;
  if selection=coalesce(previous_retry,first_answer.selected_option) then
    raise exception 'Choose an answer you have not just tried';
  end if;
  select * into key_row from public.mcq_keys where question_id=p_question_id;
  if not found then raise exception 'Question answer key unavailable'; end if;

  is_correct:=case when question.question_type='multiple_select'
    then selection @> key_row.correct_option and selection <@ key_row.correct_option
    else selection=key_row.correct_option end;
  select coalesce(max(retry_no),0)+1 into retry_number
    from public.quiz_answer_retries where attempt_id=attempt.id and question_id=p_question_id;
  insert into public.quiz_answer_retries(user_id,attempt_id,question_id,retry_no,selected_option,confidence,correct)
    values(owner_id,attempt.id,p_question_id,retry_number,selection,p_confidence,is_correct);
  return jsonb_build_object('retry_no',retry_number,'correct',is_correct,
    'correct_option',key_row.correct_option,'explanation',key_row.explanation,
    'misconception',key_row.misconception,'revisit_concept',question.concept_tag);
end $$;

create function public.get_student_learning_insights(
  p_course_id uuid default null,p_from timestamptz default null,p_to timestamptz default null
) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare learner uuid:=auth.uid(); result jsonb;
begin
  if learner is null or not exists(select 1 from public.profiles where id=learner and role='student') then
    raise exception 'Student account required' using errcode='42501';
  end if;
  if p_from is not null and p_to is not null and p_from>=p_to then raise exception 'Invalid date range'; end if;

  with first_answers as (
    select b.attempt_id,b.question_id,b.correct,b.confidence,q.concept_tag,b.committed_at
    from public.quiz_answers b
    join public.quiz_attempts a on a.id=b.attempt_id and a.user_id=learner
    join public.mcq_questions q on q.id=b.question_id
    join public.activity_versions v on v.id=q.activity_version_id
    join public.topics t on t.id=v.topic_id
    join public.modules m on m.id=t.module_id
    where b.correct is not null and (p_course_id is null or m.course_id=p_course_id)
      and (p_from is null or b.committed_at>=p_from) and (p_to is null or b.committed_at<p_to)
  ), retry_rows as (
    select r.attempt_id,r.question_id,r.retry_no,r.correct,r.created_at,q.concept_tag
    from public.quiz_answer_retries r
    join public.quiz_attempts a on a.id=r.attempt_id and a.user_id=learner
    join public.mcq_questions q on q.id=r.question_id
    join public.activity_versions v on v.id=q.activity_version_id
    join public.topics t on t.id=v.topic_id
    join public.modules m on m.id=t.module_id
    where r.user_id=learner and (p_course_id is null or m.course_id=p_course_id)
      and (p_from is null or r.created_at>=p_from) and (p_to is null or r.created_at<p_to)
  ), latest_retry as (
    select distinct on (attempt_id,question_id) attempt_id,question_id,correct,concept_tag
    from retry_rows order by attempt_id,question_id,retry_no desc
  ), confidence_rows as (
    select confidence as level,count(*) filter(where correct) as correct,count(*) as n
    from first_answers where confidence is not null group by confidence
  ), concept_rows as (
    select concept_tag as concept,count(*) filter(where correct) as correct,count(*) as n
    from first_answers group by concept_tag
  )
  select jsonb_build_object(
    'first_try',jsonb_build_object('correct',coalesce((select count(*) from first_answers where correct),0),
      'n',(select count(*) from first_answers)),
    'confidence',coalesce((select jsonb_agg(jsonb_build_object('level',level,'correct',correct,'n',n)
      order by case level when 'low' then 1 when 'medium' then 2 else 3 end) from confidence_rows),'[]'::jsonb),
    'retry',jsonb_build_object('attempts',(select count(*) from retry_rows),
      'questions_retried',(select count(*) from latest_retry),
      'recovered',(select count(*) from latest_retry where correct)),
    'concepts',coalesce((select jsonb_agg(jsonb_build_object('concept',c.concept,'correct',c.correct,'n',c.n,
      'questions_retried',coalesce(r.questions_retried,0),'recovered',coalesce(r.recovered,0)) order by c.concept)
      from concept_rows c left join (
        select concept_tag,count(*) as questions_retried,count(*) filter(where correct) as recovered
        from latest_retry group by concept_tag
      ) r on r.concept_tag=c.concept),'[]'::jsonb)
  ) into result;
  return result;
end $$;

revoke all on function public.retry_practice_answer(uuid,uuid,jsonb,text) from public,anon,service_role;
grant execute on function public.retry_practice_answer(uuid,uuid,jsonb,text) to authenticated;
revoke all on function public.get_student_learning_insights(uuid,timestamptz,timestamptz) from public,anon,service_role;
grant execute on function public.get_student_learning_insights(uuid,timestamptz,timestamptz) to authenticated;

commit;
notify pgrst,'reload schema';
