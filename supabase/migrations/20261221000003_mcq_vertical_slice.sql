-- All grading and publishing writes pass through checked server functions.
alter function public.set_updated_at() set search_path = public;
alter function public.create_user_profile() set search_path = public;
alter function public.is_admin() set search_path = public;
-- Keep privileged implementations outside PostgREST's exposed schema.
alter function public.is_admin() set schema private;
create function public.is_admin() returns boolean language sql stable security invoker
set search_path = public as $$ select private.is_admin() $$;
revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;
alter function public.catalog_activity_counts() set schema private;
create function public.catalog_activity_counts()
returns table (activity_version_id uuid, item_count bigint, case_minutes integer)
language sql stable security invoker set search_path = '' as $$
  select * from private.catalog_activity_counts();
$$;
revoke all on function public.catalog_activity_counts() from public, anon, authenticated;
grant execute on function public.catalog_activity_counts() to anon, authenticated;

-- Some hosted projects include this DDL event trigger. Its trigger invocation remains
-- active; browser roles do not need permission to execute the trigger function directly.
do $$ begin
  if exists (select 1 from pg_proc where oid=to_regprocedure('public.rls_auto_enable()') and prorettype='event_trigger'::regtype) then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;

alter table public.mcq_questions add column cognitive_type text not null default 'reasoning'
  check (cognitive_type in ('recall','reasoning','code','application'));
alter table public.quiz_answers alter column committed_at drop not null;
alter table public.quiz_answers alter column committed_at drop default;
update public.quiz_answers set committed_at = null where correct is null;
alter table public.quiz_attempts add column timed boolean not null default false;
-- Step 5 allowed working attempts to supply their own order. Preserve complete valid orders,
-- and repair any incomplete/duplicate order on an unfinished attempt before server grading.
with assigned as (
  select a.id, coalesce(jsonb_agg(q.id order by q.external_id) filter (where q.id is not null),'[]') as question_ids
  from public.quiz_attempts a left join public.mcq_questions q on q.activity_version_id=a.activity_version_id
  where a.status='in_progress' group by a.id
)
update public.quiz_attempts a set question_order=assigned.question_ids from assigned
where a.id=assigned.id and (jsonb_array_length(a.question_order)<>jsonb_array_length(assigned.question_ids)
  or not (a.question_order @> assigned.question_ids and a.question_order <@ assigned.question_ids));

-- Disallow bypassing assigned question order, one-shot practice checks, and publication.
revoke insert, update on public.quiz_attempts, public.quiz_answers from authenticated;
revoke insert (user_id, activity_version_id, mode, question_order), update (question_order) on public.quiz_attempts from authenticated;
revoke insert (attempt_id, question_id, selected_option, confidence, flagged), update (selected_option, confidence, flagged) on public.quiz_answers from authenticated;
revoke insert, update, delete on public.mcq_questions from authenticated;
drop policy admin_content on public.activity_versions;
create policy admin_activity_read on public.activity_versions for select to authenticated using (private.is_admin());
create policy admin_other_activity_write on public.activity_versions for all to authenticated
  using (private.is_admin() and type <> 'quiz') with check (private.is_admin() and type <> 'quiz');
revoke insert, update, delete on public.import_batches from authenticated;
revoke insert on public.publish_events from authenticated;

create function private.admin_import_mcq_csv(p_topic_id uuid, p_headers text[], p_rows jsonb,
  p_mode text, p_validate_only boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  required text[] := array['question_id','question','option_a','option_b','option_c','option_d','correct_option','explanation','concept_tag','difficulty','question_type'];
  optional text[] := array['common_misconception','lecture_timestamp_seconds','code_snippet'];
  errors jsonb := '[]'; row_errors text[]; entry jsonb; row_no bigint; fields jsonb;
  normalized jsonb := '[]'; seen text[] := '{}'; field text; external text; opts text[];
  draft uuid; version_number int; new_question uuid; checksum text;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  if p_mode is null or p_mode not in ('replace_draft','append_draft') then raise exception 'Invalid import mode'; end if;
  perform 1 from public.topics where id=p_topic_id for update;
  if not found then raise exception 'Topic not found'; end if;
  select id into draft from public.activity_versions where topic_id=p_topic_id and type='quiz' and state='draft' order by version_no desc limit 1 for update;
  if p_headers is null or not (required <@ p_headers) or not (p_headers <@ (required || optional))
    or cardinality(p_headers) <> (select count(distinct h) from unnest(p_headers) h) then
    errors := jsonb_build_array(jsonb_build_object('row',1,'errors',jsonb_build_array('Headers must contain every required field, optional fields only, and no duplicates.')));
  elsif p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    errors := jsonb_build_array(jsonb_build_object('row',2,'errors',jsonb_build_array('CSV rows must be an array.')));
  elsif jsonb_array_length(p_rows)=0 then
    errors := jsonb_build_array(jsonb_build_object('row',2,'errors',jsonb_build_array('CSV must contain at least one data row.')));
  else
    for entry,row_no in select value, ordinality from jsonb_array_elements(p_rows) with ordinality loop
      row_errors := '{}';
      if jsonb_typeof(entry) <> 'array' then
        errors := errors || jsonb_build_array(jsonb_build_object('row',row_no+1,'errors',jsonb_build_array('CSV record must be an array.')));
        continue;
      end if;
      if jsonb_array_length(entry) <> cardinality(p_headers) then
        errors := errors || jsonb_build_array(jsonb_build_object('row',row_no+1,'errors',jsonb_build_array('Column count does not match headers.')));
        continue;
      end if;
      if exists(select 1 from jsonb_array_elements(entry) x where jsonb_typeof(x)<>'string') then
        errors := errors || jsonb_build_array(jsonb_build_object('row',row_no+1,'errors',jsonb_build_array('CSV cells must be text.')));
        continue;
      end if;
      select jsonb_object_agg(h, btrim(coalesce(entry->>(i-1)::int,''))) into fields from unnest(p_headers) with ordinality as x(h,i);
      foreach field in array required loop
        if coalesce(fields->>field,'')='' then row_errors := array_append(row_errors,field || ' is required.'); end if;
      end loop;
      external := fields->>'question_id';
      if external=any(seen) then row_errors := array_append(row_errors,'Duplicate question_id in upload.'); end if;
      seen := array_append(seen,external);
      if p_mode='append_draft' and exists(select 1 from public.mcq_questions where activity_version_id=draft and external_id=external) then
        row_errors := array_append(row_errors,'question_id already exists in draft.');
      end if;
      opts := array[fields->>'option_a', fields->>'option_b', fields->>'option_c', fields->>'option_d'];
      if (select count(distinct lower(o)) from unnest(opts) o)<>4 then row_errors := array_append(row_errors,'Options A–D must be distinct.'); end if;
      if fields->>'correct_option' not in ('A','B','C','D') then row_errors := array_append(row_errors,'correct_option must be A, B, C or D.'); end if;
      if fields->>'difficulty' not in ('easy','medium','hard') then row_errors := array_append(row_errors,'difficulty must be easy, medium or hard.'); end if;
      if fields->>'question_type' not in ('recall','reasoning','code','application') then row_errors := array_append(row_errors,'Invalid question_type.'); end if;
      if coalesce(fields->>'lecture_timestamp_seconds','')<>'' then
        if fields->>'lecture_timestamp_seconds' !~ '^[0-9]{1,10}$' then row_errors := array_append(row_errors,'Timestamp must be a nonnegative integer.');
        elsif (fields->>'lecture_timestamp_seconds')::bigint > 2147483647 then row_errors := array_append(row_errors,'Timestamp exceeds integer range.'); end if;
      end if;
      if cardinality(row_errors)>0 then errors := errors || jsonb_build_array(jsonb_build_object('row',row_no+1,'question_id',external,'errors',row_errors)); end if;
      normalized := normalized || jsonb_build_array(fields);
    end loop;
  end if;
  checksum := md5(jsonb_build_array(p_headers,p_rows,p_mode)::text);
  if jsonb_array_length(errors)>0 then
    if draft is not null and not p_validate_only then
      insert into public.import_batches(admin_id,draft_version_id,kind,checksum,status,error_report)
      values(auth.uid(),draft,'quiz',checksum,'failed',errors);
    end if;
    return jsonb_build_object('ok',false,'errors',errors,'count',0,'draft_id',draft);
  end if;
  if p_validate_only then return jsonb_build_object('ok',true,'errors',errors,'count',jsonb_array_length(normalized),'draft_id',draft); end if;
  if draft is null then
    select coalesce(max(version_no),0)+1 into version_number from public.activity_versions where topic_id=p_topic_id and type='quiz';
    insert into public.activity_versions(topic_id,type,version_no) values(p_topic_id,'quiz',version_number) returning id into draft;
  end if;
  if p_mode='replace_draft' then delete from public.mcq_questions where activity_version_id=draft; end if;
  for fields in select value from jsonb_array_elements(normalized) loop
    insert into public.mcq_questions(activity_version_id,external_id,question,options,concept_tag,difficulty,question_type,cognitive_type,code_snippet,timestamp_seconds)
    values(draft,fields->>'question_id',fields->>'question',jsonb_build_array(fields->>'option_a',fields->>'option_b',fields->>'option_c',fields->>'option_d'),
      fields->>'concept_tag',case fields->>'difficulty' when 'easy' then 'Easy' when 'medium' then 'Intermediate' else 'Advanced' end,
      'single_choice',fields->>'question_type',nullif(fields->>'code_snippet',''),nullif(fields->>'lecture_timestamp_seconds','')::int) returning id into new_question;
    insert into public.mcq_keys(question_id,correct_option,explanation,misconception)
    values(new_question,to_jsonb(ascii(fields->>'correct_option')-65),fields->>'explanation',nullif(fields->>'common_misconception',''));
  end loop;
  insert into public.import_batches(admin_id,draft_version_id,kind,checksum,status) values(auth.uid(),draft,'quiz',checksum,'committed');
  return jsonb_build_object('ok',true,'errors',errors,'count',jsonb_array_length(normalized),'draft_id',draft);
end $$;

create function private.admin_publish_quiz_activity(p_topic_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare draft uuid; previous uuid; question_count int;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  perform 1 from public.topics where id=p_topic_id for update;
  select id into draft from public.activity_versions where topic_id=p_topic_id and type='quiz' and state='draft' order by version_no desc limit 1 for update;
  if draft is null then raise exception 'Import a quiz draft before publishing'; end if;
  select count(*) into question_count from public.mcq_questions where activity_version_id=draft;
  if question_count=0 or exists(select 1 from public.mcq_questions q left join public.mcq_keys k on k.question_id=q.id where q.activity_version_id=draft and k.question_id is null) then
    raise exception 'Draft must contain questions with answer keys';
  end if;
  update public.activity_versions set state='archived' where topic_id=p_topic_id and type='quiz' and state='published' returning id into previous;
  update public.activity_versions set state='published',published_at=now() where id=draft;
  insert into public.publish_events(admin_id,topic_id,versions,action) values(auth.uid(),p_topic_id,jsonb_build_object('quiz',draft,'archived',previous),'publish');
  return jsonb_build_object('version_id',draft,'count',question_count);
end $$;

-- This projection never includes a key. Committed practice feedback is retrieved separately.
create function private.quiz_questions(p_version uuid,p_order jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'question',q.question,'options',q.options,
    'concept_tag',q.concept_tag,'difficulty',q.difficulty,'question_type',q.question_type,'cognitive_type',q.cognitive_type,
    'code_snippet',q.code_snippet,'timestamp_seconds',q.timestamp_seconds) order by x.ord),'[]')
  from jsonb_array_elements_text(p_order) with ordinality x(id,ord) join public.mcq_questions q on q.id::text=x.id and q.activity_version_id=p_version;
$$;

create function private.start_quiz_attempt(p_topic_id uuid,p_mode public.quiz_mode default 'practice',p_attempt_id uuid default null,p_timed boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); attempt public.quiz_attempts%rowtype; version uuid; assigned jsonb; answers jsonb;
begin
  if owner_id is not null then
    perform 1 from public.profiles where id=owner_id for update;
    if not found then raise exception 'Profile unavailable'; end if;
    select a.* into attempt from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id
    where a.user_id=owner_id and v.topic_id=p_topic_id and (p_attempt_id is not null and a.id=p_attempt_id or p_attempt_id is null and a.status='in_progress')
    order by a.started_at desc limit 1;
    if p_attempt_id is not null and attempt.id is null then raise exception 'Attempt unavailable' using errcode='42501'; end if;
  elsif p_attempt_id is not null or p_mode is distinct from 'practice' then raise exception 'Sign in for saved or test attempts' using errcode='42501'; end if;
  if attempt.id is null then
    perform 1 from public.topics where id=p_topic_id for share;
    select id into version from public.activity_versions where topic_id=p_topic_id and type='quiz' and state='published' and private.is_public_activity(id);
    if version is null then raise exception 'Published quiz unavailable'; end if;
    select coalesce(jsonb_agg(id order by external_id),'[]') into assigned from
      (select id,external_id from public.mcq_questions where activity_version_id=version order by external_id limit case when owner_id is null then 3 else null end) q;
    if jsonb_array_length(assigned)=0 then raise exception 'Quiz contains no questions'; end if;
    if owner_id is null then return jsonb_build_object('id',null,'guest',true,'mode','practice','status','in_progress','questions',private.quiz_questions(version,assigned),'answers','[]'::jsonb,'timed',false,'started_at',now()); end if;
    if p_mode is null then raise exception 'Quiz mode required'; end if;
    insert into public.quiz_attempts(user_id,activity_version_id,mode,question_order,timed) values(owner_id,version,p_mode,assigned,p_timed) returning * into attempt;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('question_id',a.question_id,'selected_option',a.selected_option,'confidence',a.confidence,'flagged',a.flagged,
    'committed_at',a.committed_at,'feedback',case when attempt.mode='practice' and a.committed_at is not null then
      jsonb_build_object('correct',a.correct,'correct_option',k.correct_option,'explanation',k.explanation,'misconception',k.misconception) end)),'[]')
  into answers from public.quiz_answers a left join public.mcq_keys k on k.question_id=a.question_id where a.attempt_id=attempt.id;
  return jsonb_build_object('id',attempt.id,'guest',false,'mode',attempt.mode,'status',attempt.status,'questions',private.quiz_questions(attempt.activity_version_id,attempt.question_order),'answers',answers,'timed',attempt.timed,'started_at',attempt.started_at);
end $$;

create function private.owned_quiz_attempt(p_attempt_id uuid) returns public.quiz_attempts
language plpgsql set search_path = '' as $$
declare attempt public.quiz_attempts%rowtype;
begin
  select * into attempt from public.quiz_attempts where id=p_attempt_id and user_id=auth.uid() for update;
  if not found then raise exception 'Attempt unavailable' using errcode='42501'; end if;
  return attempt;
end $$;

create function private.save_quiz_answer(p_attempt_id uuid,p_question_id uuid,p_selected_option jsonb,p_confidence text,p_flagged boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare attempt public.quiz_attempts%rowtype; q public.mcq_questions%rowtype; answer public.quiz_answers%rowtype; selection jsonb := nullif(p_selected_option,'null'::jsonb);
begin
  attempt := private.owned_quiz_attempt(p_attempt_id);
  if attempt.status<>'in_progress' then raise exception 'Attempt is closed'; end if;
  select * into q from public.mcq_questions where id=p_question_id and activity_version_id=attempt.activity_version_id and attempt.question_order ? p_question_id::text;
  if not found then raise exception 'Question is not assigned'; end if;
  if p_confidence is not null and p_confidence not in ('low','medium','high') or p_flagged is null then raise exception 'Invalid answer metadata'; end if;
  if selection is not null then
    if q.question_type='single_choice' then
      if jsonb_typeof(selection)<>'number' or selection::text !~ '^[0-9]+$' then raise exception 'Invalid selection'; end if;
      if (selection::text)::numeric>=jsonb_array_length(q.options) then raise exception 'Option out of range'; end if;
    else
      if jsonb_typeof(selection)<>'array' then raise exception 'Select an array of options'; end if;
      if jsonb_array_length(selection)=0 or exists(select 1 from jsonb_array_elements(selection) x where jsonb_typeof(x)<>'number' or x::text !~ '^[0-9]+$') then raise exception 'Invalid selections'; end if;
      if exists(select 1 from jsonb_array_elements_text(selection) x where x::numeric>=jsonb_array_length(q.options)) then raise exception 'Option out of range'; end if;
      select jsonb_agg(distinct x order by x) into selection from jsonb_array_elements(selection) x;
    end if;
  end if;
  select * into answer from public.quiz_answers where attempt_id=p_attempt_id and question_id=p_question_id;
  if answer.committed_at is not null then
    if answer.selected_option is distinct from selection or answer.confidence is distinct from p_confidence then raise exception 'Practice answer is already committed'; end if;
    update public.quiz_answers set flagged=p_flagged where attempt_id=p_attempt_id and question_id=p_question_id;
  else
    insert into public.quiz_answers(attempt_id,question_id,selected_option,confidence,flagged) values(p_attempt_id,p_question_id,selection,p_confidence,p_flagged)
    on conflict(attempt_id,question_id) do update set selected_option=excluded.selected_option,confidence=excluded.confidence,flagged=excluded.flagged;
  end if;
  return jsonb_build_object('saved',true);
end $$;

create function private.grade_quiz_answer(p_attempt_id uuid,p_question_id uuid) returns jsonb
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
  reason := case when not answer.correct and answer.confidence='high' then 'confident_wrong' when not answer.correct then 'incorrect' when coalesce(answer.confidence,'low')='low' then 'low_confidence' end;
  if reason is not null then
    insert into public.review_items(user_id,source_type,source_version_id,question_id,reason,last_attempt_id)
    values(attempt.user_id,'quiz',attempt.activity_version_id,p_question_id,reason,p_attempt_id)
    on conflict(user_id,source_version_id,question_id) where question_id is not null do update set reason=excluded.reason,last_attempt_id=excluded.last_attempt_id,state='due',due_at=now();
  end if;
  return jsonb_build_object('correct',answer.correct,'correct_option',key_row.correct_option,'explanation',key_row.explanation,'misconception',key_row.misconception);
end $$;

create function private.check_practice_answer(p_attempt_id uuid,p_question_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare attempt public.quiz_attempts%rowtype;
begin
  attempt := private.owned_quiz_attempt(p_attempt_id);
  if attempt.mode<>'practice' or attempt.status<>'in_progress' or not (attempt.question_order ? p_question_id::text) then raise exception 'Practice question unavailable'; end if;
  if not exists(select 1 from public.quiz_answers where attempt_id=p_attempt_id and question_id=p_question_id and selected_option is not null) then raise exception 'Select an answer first'; end if;
  return private.grade_quiz_answer(p_attempt_id,p_question_id);
end $$;

create function private.get_quiz_attempt_result(p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare attempt public.quiz_attempts%rowtype; questions jsonb; concepts jsonb;
begin
  attempt := private.owned_quiz_attempt(p_attempt_id);
  if attempt.status<>'submitted' then raise exception 'Submit the attempt before reviewing results' using errcode='42501'; end if;
  select coalesce(jsonb_agg(j.value || jsonb_build_object('selected_option',a.selected_option,'confidence',a.confidence,'flagged',coalesce(a.flagged,false),
    'correct',coalesce(a.correct,false),'correct_option',k.correct_option,'explanation',k.explanation,'misconception',k.misconception) order by j.ord),'[]') into questions
  from jsonb_array_elements(private.quiz_questions(attempt.activity_version_id,attempt.question_order)) with ordinality j(value,ord)
  join public.mcq_keys k on k.question_id=(j.value->>'id')::uuid left join public.quiz_answers a on a.attempt_id=attempt.id and a.question_id=k.question_id;
  select coalesce(jsonb_agg(to_jsonb(c) order by concept),'[]') into concepts from
    (select value->>'concept_tag' as concept,count(*) as n,count(*) filter(where (value->>'correct')::boolean) as correct from jsonb_array_elements(questions) group by 1) c;
  return jsonb_build_object('id',attempt.id,'topic_id',(select topic_id from public.activity_versions where id=attempt.activity_version_id),'mode',attempt.mode,'score',attempt.score,'total',jsonb_array_length(attempt.question_order),'submitted_at',attempt.submitted_at,'questions',questions,'concepts',concepts);
end $$;

create function private.submit_quiz_attempt(p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare attempt public.quiz_attempts%rowtype; question_id uuid; topic uuid;
begin
  attempt := private.owned_quiz_attempt(p_attempt_id);
  if attempt.status='submitted' then return private.get_quiz_attempt_result(p_attempt_id); end if;
  if attempt.status<>'in_progress' then raise exception 'Attempt is closed'; end if;
  for question_id in select value::uuid from jsonb_array_elements_text(attempt.question_order) loop
    perform private.grade_quiz_answer(attempt.id,question_id);
  end loop;
  update public.quiz_attempts set status='submitted',submitted_at=now(),score=(select count(*) from public.quiz_answers a where a.attempt_id=attempt.id and a.correct and attempt.question_order ? a.question_id::text) where id=attempt.id;
  select topic_id into topic from public.activity_versions where id=attempt.activity_version_id;
  insert into public.activity_progress(user_id,topic_id,activity_version_id,state,completed_at) values(attempt.user_id,topic,attempt.activity_version_id,'completed',now())
  on conflict(user_id,activity_version_id) do update set state='completed',completed_at=excluded.completed_at;
  return private.get_quiz_attempt_result(p_attempt_id);
end $$;

create function private.get_quiz_overview(p_topic_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('count',(select count(*) from public.mcq_questions q join public.activity_versions v on v.id=q.activity_version_id where v.topic_id=p_topic_id and v.type='quiz' and private.is_public_activity(v.id)),
    'attempts',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'mode',a.mode,'status',a.status,'started_at',a.started_at,'score',a.score,'total',jsonb_array_length(a.question_order),'answered',(select count(*) from public.quiz_answers b where b.attempt_id=a.id and b.selected_option is not null)) order by a.started_at desc)
    from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id where v.topic_id=p_topic_id and a.user_id=auth.uid() and a.status<>'abandoned'),'[]'));
$$;

-- Public wrappers are invokers; only the narrowly scoped, checked implementations have elevated rights.
create function public.admin_import_mcq_csv(p_topic_id uuid,p_headers text[],p_rows jsonb,p_mode text,p_validate_only boolean default false) returns jsonb language sql security invoker set search_path='' as $$ select private.admin_import_mcq_csv(p_topic_id,p_headers,p_rows,p_mode,p_validate_only) $$;
create function public.admin_publish_quiz_activity(p_topic_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.admin_publish_quiz_activity(p_topic_id) $$;
create function public.start_quiz_attempt(p_topic_id uuid,p_mode public.quiz_mode default 'practice',p_attempt_id uuid default null,p_timed boolean default false) returns jsonb language sql security invoker set search_path='' as $$ select private.start_quiz_attempt(p_topic_id,p_mode,p_attempt_id,p_timed) $$;
create function public.save_quiz_answer(p_attempt_id uuid,p_question_id uuid,p_selected_option jsonb,p_confidence text,p_flagged boolean) returns jsonb language sql security invoker set search_path='' as $$ select private.save_quiz_answer(p_attempt_id,p_question_id,p_selected_option,p_confidence,p_flagged) $$;
create function public.check_practice_answer(p_attempt_id uuid,p_question_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.check_practice_answer(p_attempt_id,p_question_id) $$;
create function public.submit_quiz_attempt(p_attempt_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.submit_quiz_attempt(p_attempt_id) $$;
create function public.get_quiz_attempt_result(p_attempt_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.get_quiz_attempt_result(p_attempt_id) $$;
create function public.get_quiz_overview(p_topic_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select private.get_quiz_overview(p_topic_id) $$;

do $$ declare signature text; ns text; begin
  foreach signature in array array['admin_import_mcq_csv(uuid,text[],jsonb,text,boolean)','admin_publish_quiz_activity(uuid)','start_quiz_attempt(uuid,public.quiz_mode,uuid,boolean)','save_quiz_answer(uuid,uuid,jsonb,text,boolean)','check_practice_answer(uuid,uuid)','submit_quiz_attempt(uuid)','get_quiz_attempt_result(uuid)','get_quiz_overview(uuid)'] loop
    foreach ns in array array['public','private'] loop
      execute format('revoke all on function %I.%s from public, anon, authenticated',ns,signature);
      execute format('grant execute on function %I.%s to authenticated',ns,signature);
      if signature like 'start_quiz_attempt%' or signature like 'get_quiz_overview%' then execute format('grant execute on function %I.%s to anon',ns,signature); end if;
    end loop;
  end loop;
end $$;
revoke all on function private.quiz_questions(uuid,jsonb),private.owned_quiz_attempt(uuid),private.grade_quiz_answer(uuid,uuid) from public,anon,authenticated;
notify pgrst, 'reload schema';
