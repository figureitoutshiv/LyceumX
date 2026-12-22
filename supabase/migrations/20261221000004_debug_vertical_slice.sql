-- The exposed RPCs are invokers. Their privileged implementations live in private.
revoke create on schema public from public, anon, authenticated;
grant usage on schema private to service_role;
alter table public.code_challenges alter column dependency_profile set default 'python-stdlib-v1';
update public.code_challenges set dependency_profile='python-stdlib-v1' where dependency_profile='stdlib';
alter table public.code_submissions add column execution_started_at timestamptz;
alter table public.code_submissions add column completed_at timestamptz;
alter table public.code_submissions add constraint debug_submission_outcome_check
  check (outcome is null or outcome in ('independent_pass','assisted_pass','solution_reviewed','failed','timeout','error'));
create index if not exists code_submissions_owner_challenge_idx on public.code_submissions(user_id,challenge_id,created_at desc);
create index if not exists debug_events_owner_challenge_idx on public.debug_events(user_id,challenge_id,event_type,created_at);

-- Browser writes cannot bypass the submission, hint or release state machines.
revoke insert, update, delete on public.code_challenges,public.code_test_cases,public.code_drafts,public.code_submissions,public.debug_events from authenticated;
revoke insert (user_id,challenge_id,code), update (code) on public.code_drafts from authenticated;
revoke insert (user_id,challenge_id,request_id,code,run_kind) on public.code_submissions from authenticated;
revoke insert (user_id,challenge_id,event_type,event_value) on public.debug_events from authenticated;
drop policy admin_other_activity_write on public.activity_versions;
create policy admin_other_activity_write on public.activity_versions for all to authenticated
  using (private.is_admin() and type not in ('quiz','debug')) with check (private.is_admin() and type not in ('quiz','debug'));

create function private.admin_import_debug_csv(p_topic_id uuid,p_headers text[],p_rows jsonb,p_mode text,p_validate_only boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  required text[] := array['challenge_id','title','problem_description','errored_code','correct_code','language','dependency_profile','entrypoint','difficulty','bug_type','concept_tag','hint_1','test_cases','solution_explanation'];
  optional text[] := array['hint_2','hint_3']; errors jsonb := '[]'; row_errors text[]; fields jsonb;
  entry jsonb; row_no bigint; field text; external text; seen text[] := '{}'; normalized jsonb := '[]';
  tests jsonb; test jsonb; test_no bigint; test_ids text[]; visible_count int; hidden_count int; hints jsonb;
  draft uuid; version_number int; new_challenge uuid; checksum text;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  if p_mode is null or p_mode not in ('replace_draft','append_draft') then raise exception 'Invalid import mode'; end if;
  perform 1 from public.topics where id=p_topic_id for update;
  if not found then raise exception 'Topic not found'; end if;
  select id into draft from public.activity_versions where topic_id=p_topic_id and type='debug' and state='draft' order by version_no desc limit 1 for update;
  if p_headers is null or not (required <@ p_headers) or not (p_headers <@ (required || optional)) or cardinality(p_headers)<>(select count(distinct h) from unnest(p_headers) h) then
    errors:=jsonb_build_array(jsonb_build_object('row',1,'errors',jsonb_build_array('Headers must contain all required fields, optional fields only, and no duplicates.')));
  elsif p_rows is null or jsonb_typeof(p_rows)<>'array' then
    errors:=jsonb_build_array(jsonb_build_object('row',2,'errors',jsonb_build_array('CSV records must be an array.')));
  elsif jsonb_array_length(p_rows)=0 then
    errors:=jsonb_build_array(jsonb_build_object('row',2,'errors',jsonb_build_array('CSV must contain data rows.')));
  else
    for entry,row_no in select value,ordinality from jsonb_array_elements(p_rows) with ordinality loop
      row_errors:='{}'; tests:=null; visible_count:=0; hidden_count:=0; test_ids:='{}';
      if jsonb_typeof(entry)<>'array' then
        errors:=errors||jsonb_build_array(jsonb_build_object('row',row_no+1,'errors',jsonb_build_array('CSV record must be an array.'))); continue;
      end if;
      if jsonb_array_length(entry)<>cardinality(p_headers) then
        errors:=errors||jsonb_build_array(jsonb_build_object('row',row_no+1,'errors',jsonb_build_array('Column count does not match headers.'))); continue;
      end if;
      if exists(select 1 from jsonb_array_elements(entry) x where jsonb_typeof(x)<>'string') then
        errors:=errors||jsonb_build_array(jsonb_build_object('row',row_no+1,'errors',jsonb_build_array('CSV cells must be text.'))); continue;
      end if;
      select jsonb_object_agg(h,case when h in ('errored_code','correct_code') then entry->>(i-1)::int else btrim(entry->>(i-1)::int) end)
        into fields from unnest(p_headers) with ordinality x(h,i);
      foreach field in array required loop
        if coalesce(btrim(fields->>field,E' \t\r\n'),'')='' then row_errors:=array_append(row_errors,field||' is required.'); end if;
      end loop;
      external:=fields->>'challenge_id';
      if external=any(seen) then row_errors:=array_append(row_errors,'Duplicate challenge_id in upload.'); end if;
      seen:=array_append(seen,external);
      if p_mode='append_draft' and exists(select 1 from public.code_challenges where activity_version_id=draft and external_id=external) then row_errors:=array_append(row_errors,'challenge_id already exists in draft.'); end if;
      if fields->>'language'<>'python' then row_errors:=array_append(row_errors,'language must be python.'); end if;
      if fields->>'dependency_profile'<>'python-stdlib-v1' then row_errors:=array_append(row_errors,'Only python-stdlib-v1 is available.'); end if;
      if fields->>'entrypoint' !~ '^[A-Za-z_][A-Za-z0-9_]{0,127}$' or fields->>'entrypoint' like '\_\_%' escape '\' then row_errors:=array_append(row_errors,'entrypoint must be a Python function identifier.'); end if;
      if lower(fields->>'difficulty') not in ('easy','medium','hard','intermediate','advanced') then row_errors:=array_append(row_errors,'difficulty must be easy, medium or hard.'); end if;
      if octet_length(fields->>'errored_code')>32768 or octet_length(fields->>'correct_code')>32768 then row_errors:=array_append(row_errors,'Code exceeds 32 KiB.'); end if;
      if coalesce(fields->>'hint_3','')<>'' and coalesce(fields->>'hint_2','')='' then row_errors:=array_append(row_errors,'hint_2 is required before hint_3.'); end if;
      if octet_length(fields->>'test_cases')>65536 then row_errors:=array_append(row_errors,'Test data exceeds 64 KiB.');
      else
        begin tests:=(fields->>'test_cases')::jsonb;
        exception when invalid_text_representation or numeric_value_out_of_range then row_errors:=array_append(row_errors,'test_cases must be valid JSON.'); end;
      end if;
      if tests is not null then
        if jsonb_typeof(tests)<>'array' then row_errors:=array_append(row_errors,'test_cases must be a JSON array.');
        elsif jsonb_array_length(tests)<2 or jsonb_array_length(tests)>12 then row_errors:=array_append(row_errors,'Provide 2 to 12 test cases.');
        else
          for test,test_no in select value,ordinality from jsonb_array_elements(tests) with ordinality loop
            if jsonb_typeof(test)<>'object' or not (test ?& array['id','args','expected','visibility']) then row_errors:=array_append(row_errors,format('Test %s requires id, args, expected and visibility.',test_no)); continue; end if;
            if exists(select 1 from jsonb_object_keys(test) k where k not in ('id','args','expected','visibility','atol')) then row_errors:=array_append(row_errors,format('Test %s contains unknown fields.',test_no)); end if;
            if jsonb_typeof(test->'id')<>'string' or coalesce(btrim(test->>'id'),'')='' or octet_length(test->>'id')>128 then row_errors:=array_append(row_errors,format('Test %s has an invalid ID.',test_no));
            elsif (test->>'id')=any(test_ids) then row_errors:=array_append(row_errors,format('Test %s has a duplicate ID.',test_no)); end if;
            test_ids:=array_append(test_ids,test->>'id');
            if jsonb_typeof(test->'args') not in ('array','object') then row_errors:=array_append(row_errors,format('Test %s args must be an array or object.',test_no)); end if;
            if test->>'visibility'='visible' then visible_count:=visible_count+1;
            elsif test->>'visibility'='hidden' then hidden_count:=hidden_count+1;
            else row_errors:=array_append(row_errors,format('Test %s visibility must be visible or hidden.',test_no)); end if;
            if test ? 'atol' then
              if jsonb_typeof(test->'atol')<>'number' then row_errors:=array_append(row_errors,format('Test %s atol must be a nonnegative number.',test_no));
              elsif (test->>'atol')::numeric<0 or (test->>'atol')::numeric>1000000 then row_errors:=array_append(row_errors,format('Test %s atol is outside the supported range.',test_no)); end if;
            end if;
          end loop;
          if visible_count=0 or hidden_count=0 then row_errors:=array_append(row_errors,'Provide at least one visible and one hidden test.'); end if;
        end if;
      end if;
      if cardinality(row_errors)>0 then errors:=errors||jsonb_build_array(jsonb_build_object('row',row_no+1,'challenge_id',external,'errors',row_errors)); end if;
      normalized:=normalized||jsonb_build_array(fields||jsonb_build_object('test_cases',tests));
    end loop;
  end if;
  checksum:=md5(jsonb_build_array(p_headers,p_rows,p_mode)::text);
  if jsonb_array_length(errors)>0 then
    if draft is not null and not p_validate_only then insert into public.import_batches(admin_id,draft_version_id,kind,checksum,status,error_report) values(auth.uid(),draft,'debug',checksum,'failed',errors); end if;
    return jsonb_build_object('ok',false,'errors',errors,'count',0,'draft_id',draft);
  end if;
  if p_validate_only then return jsonb_build_object('ok',true,'errors',errors,'count',jsonb_array_length(normalized),'draft_id',draft); end if;
  if draft is null then
    select coalesce(max(version_no),0)+1 into version_number from public.activity_versions where topic_id=p_topic_id and type='debug';
    insert into public.activity_versions(topic_id,type,version_no) values(p_topic_id,'debug',version_number) returning id into draft;
  end if;
  if p_mode='replace_draft' then
    delete from public.code_test_cases where challenge_id in (select id from public.code_challenges where activity_version_id=draft);
    delete from public.code_challenges where activity_version_id=draft;
  end if;
  for fields in select value from jsonb_array_elements(normalized) loop
    select jsonb_agg(h order by i) into hints from unnest(array[fields->>'hint_1',fields->>'hint_2',fields->>'hint_3']) with ordinality x(h,i) where coalesce(h,'')<>'';
    insert into public.code_challenges(activity_version_id,external_id,title,description,starter_code,language,dependency_profile,entrypoint,difficulty,bug_type,concept_tag,hints_meta)
      values(draft,fields->>'challenge_id',fields->>'title',fields->>'problem_description',fields->>'errored_code','python','python-stdlib-v1',fields->>'entrypoint',
        case lower(fields->>'difficulty') when 'easy' then 'Easy' when 'medium' then 'Intermediate' when 'intermediate' then 'Intermediate' else 'Advanced' end,
        fields->>'bug_type',fields->>'concept_tag',(select jsonb_agg(jsonb_build_object('index',i,'label','Hint '||i)) from generate_series(1,jsonb_array_length(hints)) i)) returning id into new_challenge;
    insert into public.code_references(challenge_id,correct_code,explanation,hints) values(new_challenge,fields->>'correct_code',fields->>'solution_explanation',hints);
    insert into public.code_test_cases(challenge_id,external_id,args,expected,visibility,atol)
      select new_challenge,t->>'id',t->'args',t->'expected',(t->>'visibility')::public.test_visibility,(t->>'atol')::numeric from jsonb_array_elements(fields->'test_cases') t;
  end loop;
  insert into public.import_batches(admin_id,draft_version_id,kind,checksum,status) values(auth.uid(),draft,'debug',checksum,'committed');
  return jsonb_build_object('ok',true,'errors',errors,'count',jsonb_array_length(normalized),'draft_id',draft);
end $$;

create function private.admin_publish_debug_activity(p_topic_id uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare draft uuid; previous uuid; challenge_count int;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  perform 1 from public.topics where id=p_topic_id for update;
  select id into draft from public.activity_versions where topic_id=p_topic_id and type='debug' and state='draft' order by version_no desc limit 1 for update;
  if draft is null then raise exception 'Import a debugging draft before publishing'; end if;
  select count(*) into challenge_count from public.code_challenges where activity_version_id=draft;
  if challenge_count=0 or exists(select 1 from public.code_challenges c left join public.code_references r on r.challenge_id=c.id where c.activity_version_id=draft and
    (r.challenge_id is null or jsonb_array_length(r.hints)=0 or c.language<>'python' or c.dependency_profile<>'python-stdlib-v1' or
      not exists(select 1 from public.code_test_cases t where t.challenge_id=c.id and t.visibility='visible') or
      not exists(select 1 from public.code_test_cases t where t.challenge_id=c.id and t.visibility='hidden'))) then raise exception 'Each challenge needs a reference, hint, visible and hidden tests'; end if;
  update public.activity_versions set state='archived' where topic_id=p_topic_id and type='debug' and state='published' returning id into previous;
  update public.activity_versions set state='published',published_at=now() where id=draft;
  insert into public.publish_events(admin_id,topic_id,versions,action) values(auth.uid(),p_topic_id,jsonb_build_object('debug',draft,'archived',previous),'publish');
  return jsonb_build_object('version_id',draft,'count',challenge_count);
end $$;

create function private.debug_lock(p_user uuid,p_challenge uuid) returns void language sql set search_path=public as $$
  select pg_advisory_xact_lock(hashtextextended(p_user::text||':'||p_challenge::text,0));
$$;
create function private.live_debug_challenge(p_challenge uuid) returns public.code_challenges
language plpgsql stable set search_path=public as $$
declare challenge public.code_challenges%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select * into challenge from public.code_challenges where id=p_challenge and private.is_public_challenge(id);
  if not found then raise exception 'Published challenge unavailable' using errcode='42501'; end if;
  return challenge;
end $$;

create function private.debug_submission_json(s public.code_submissions) returns jsonb language sql stable set search_path=public as $$
  select jsonb_build_object('id',s.id,'challenge_id',s.challenge_id,'request_id',s.request_id,'run_kind',s.run_kind,'state',s.state,
    'outcome',s.outcome,'result',s.result_summary,'created_at',s.created_at,'completed_at',s.completed_at);
$$;

create function private.debug_category(p_user uuid,p_challenge uuid) returns text language sql stable set search_path=public as $$
  select case when exists(select 1 from public.code_submissions s where s.user_id=p_user and s.challenge_id=p_challenge and s.outcome='independent_pass') then 'independent_pass'
    when exists(select 1 from public.code_submissions s where s.user_id=p_user and s.challenge_id=p_challenge and s.outcome='assisted_pass') then 'assisted_pass'
    when exists(select 1 from public.debug_events e where e.user_id=p_user and e.challenge_id=p_challenge and e.event_type='reveal') then 'solution_reviewed'
    else 'incomplete' end;
$$;

create function private.update_debug_progress(p_user uuid,p_version uuid) returns void language plpgsql set search_path=public as $$
declare topic uuid; finished boolean;
begin
  select topic_id into topic from public.activity_versions where id=p_version;
  -- Serialize progress recomputation across multiple challenges for the same learner/release.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text||':progress:'||p_version::text,0));
  select count(*)>0 and bool_and(private.debug_category(p_user,c.id)<>'incomplete') into finished from public.code_challenges c where activity_version_id=p_version;
  insert into public.activity_progress(user_id,topic_id,activity_version_id,state,completed_at)
    values(p_user,topic,p_version,case when finished then 'completed'::public.progress_state else 'in_progress'::public.progress_state end,case when finished then now() end)
    on conflict(user_id,activity_version_id) do update set state=case when public.activity_progress.state='completed' then 'completed'::public.progress_state else excluded.state end,
      completed_at=coalesce(public.activity_progress.completed_at,excluded.completed_at);
end $$;

create function private.enqueue_debug_review(p_user uuid,p_version uuid,p_challenge uuid,p_reason text) returns void language sql set search_path=public as $$
  insert into public.review_items(user_id,source_type,source_version_id,challenge_id,reason) values(p_user,'debug',p_version,p_challenge,p_reason)
    on conflict(user_id,source_version_id,challenge_id) where challenge_id is not null do update set reason=excluded.reason,state='due',due_at=now();
$$;

create function private.get_debug_challenges(p_topic_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare learner uuid:=auth.uid(); challenges jsonb;
begin
  if learner is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'external_id',c.external_id,'title',c.title,'description',c.description,
    'starter_code',c.starter_code,'language',c.language,'dependency_profile',case when c.dependency_profile='stdlib' then 'python-stdlib-v1' else c.dependency_profile end,
    'entrypoint',c.entrypoint,'difficulty',c.difficulty,'bug_type',c.bug_type,'concept_tag',c.concept_tag,'hint_count',jsonb_array_length(r.hints),
    'visible_tests',coalesce((select jsonb_agg(jsonb_build_object('id',t.external_id,'description','Visible test '||t.external_id) order by t.external_id) from public.code_test_cases t where t.challenge_id=c.id and t.visibility='visible'),'[]'),
    'draft',d.code,'draft_updated_at',d.updated_at,'category',private.debug_category(learner,c.id),
    'unlocked_hints',coalesce((select jsonb_agg(jsonb_build_object('level',e.level,'text',r.hints->>(e.level-1)) order by e.level) from
      (select distinct (event_value->>'level')::int level from public.debug_events where user_id=learner and challenge_id=c.id and event_type='hint') e),'[]'),
    'revealed',exists(select 1 from public.debug_events where user_id=learner and challenge_id=c.id and event_type='reveal'),
    'latest_submission',(select private.debug_submission_json(s) from public.code_submissions s where s.user_id=learner and s.challenge_id=c.id order by (s.state in ('queued','running')) desc,s.created_at desc limit 1)) order by c.external_id),'[]') into challenges
  from public.code_challenges c join public.activity_versions v on v.id=c.activity_version_id join public.code_references r on r.challenge_id=c.id
    left join public.code_drafts d on d.challenge_id=c.id and d.user_id=learner
  where v.topic_id=p_topic_id and v.type='debug' and private.is_public_activity(v.id);
  return challenges;
end $$;

create function private.save_debug_draft(p_challenge_id uuid,p_code text) returns jsonb language plpgsql security definer set search_path=public as $$
declare challenge public.code_challenges%rowtype; saved timestamptz;
begin
  challenge:=private.live_debug_challenge(p_challenge_id);
  if p_code is null or octet_length(p_code)>32768 then raise exception 'Code must be at most 32 KiB'; end if;
  insert into public.code_drafts(user_id,challenge_id,code) values(auth.uid(),challenge.id,p_code)
    on conflict(user_id,challenge_id) do update set code=excluded.code returning updated_at into saved;
  return jsonb_build_object('saved',true,'updated_at',saved);
end $$;

create function private.request_debug_hint(p_challenge_id uuid,p_level int) returns jsonb language plpgsql security definer set search_path=public as $$
declare challenge public.code_challenges%rowtype; learner uuid:=auth.uid(); hints jsonb; unlocked int;
begin
  challenge:=private.live_debug_challenge(p_challenge_id);
  perform private.debug_lock(learner,challenge.id);
  select r.hints into hints from public.code_references r where challenge_id=challenge.id;
  select coalesce(max((event_value->>'level')::int),0) into unlocked from public.debug_events where user_id=learner and challenge_id=challenge.id and event_type='hint';
  if p_level is null or p_level<1 or p_level>least(3,jsonb_array_length(hints)) or p_level>unlocked+1 then raise exception 'Hints must be unlocked in sequence'; end if;
  if p_level=unlocked+1 then insert into public.debug_events(user_id,challenge_id,event_type,event_value) values(learner,challenge.id,'hint',jsonb_build_object('level',p_level)); end if;
  return jsonb_build_object('level',p_level,'text',hints->>(p_level-1));
end $$;

create function private.reveal_debug_solution(p_challenge_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare challenge public.code_challenges%rowtype; learner uuid:=auth.uid(); reference public.code_references%rowtype;
begin
  challenge:=private.live_debug_challenge(p_challenge_id);
  perform private.debug_lock(learner,challenge.id);
  select * into reference from public.code_references where challenge_id=challenge.id;
  if not found then raise exception 'Reference unavailable'; end if;
  if not exists(select 1 from public.debug_events where user_id=learner and challenge_id=challenge.id and event_type='reveal') then
    insert into public.debug_events(user_id,challenge_id,event_type) values(learner,challenge.id,'reveal');
    if private.debug_category(learner,challenge.id)='solution_reviewed' then perform private.enqueue_debug_review(learner,challenge.activity_version_id,challenge.id,'solution_reviewed'); end if;
    perform private.update_debug_progress(learner,challenge.activity_version_id);
  end if;
  return jsonb_build_object('correct_code',reference.correct_code,'explanation',reference.explanation);
end $$;

create function private.create_debug_submission(p_challenge_id uuid,p_request_id uuid,p_code text,p_run_kind public.run_kind) returns jsonb
language plpgsql security definer set search_path=public as $$
declare challenge public.code_challenges%rowtype; learner uuid:=auth.uid(); submission public.code_submissions%rowtype;
begin
  if learner is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_request_id is null or p_run_kind is null or p_code is null or octet_length(p_code)>32768 then raise exception 'Invalid submission or code exceeds 32 KiB'; end if;
  perform private.debug_lock(learner,p_challenge_id);
  select * into submission from public.code_submissions where request_id=p_request_id;
  if found then
    if submission.user_id<>learner or submission.challenge_id<>p_challenge_id or submission.run_kind<>p_run_kind or submission.code<>p_code then raise exception 'Request ID already used' using errcode='42501'; end if;
    return private.debug_submission_json(submission);
  end if;
  challenge:=private.live_debug_challenge(p_challenge_id);
  -- A stranded submission can be resumed by its request ID; expire after the maximum job lifetime.
  update public.code_submissions set state='failed',outcome='error',completed_at=now(),result_summary=jsonb_build_object('status','runner_unavailable','visible_results','[]'::jsonb,'hidden_summary',jsonb_build_object('passed',0,'failed',0))
    where user_id=learner and challenge_id=challenge.id and state in ('queued','running') and created_at<now()-interval '5 minutes';
  if exists(select 1 from public.code_submissions where user_id=learner and challenge_id=challenge.id and state in ('queued','running')) then raise exception 'A submission is already queued or running'; end if;
  insert into public.code_submissions(user_id,challenge_id,request_id,code,run_kind) values(learner,challenge.id,p_request_id,p_code,p_run_kind)
    on conflict(request_id) do nothing returning * into submission;
  if submission.id is null then raise exception 'Request ID already used' using errcode='42501'; end if;
  return private.debug_submission_json(submission);
end $$;

create function private.get_debug_submission(p_submission_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare submission public.code_submissions%rowtype;
begin
  select * into submission from public.code_submissions where id=p_submission_id and user_id=auth.uid();
  if not found then raise exception 'Submission unavailable' using errcode='42501'; end if;
  return private.debug_submission_json(submission);
end $$;

-- Service-role-only endpoints. Only the authenticated Edge Function receives runner inputs.
create function private.claim_debug_submission(p_user_id uuid,p_submission_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare submission public.code_submissions%rowtype; challenge public.code_challenges%rowtype; tests jsonb;
begin
  select * into submission from public.code_submissions where id=p_submission_id and user_id=p_user_id for update;
  if not found then raise exception 'Submission unavailable' using errcode='42501'; end if;
  if submission.state in ('completed','failed') then return jsonb_build_object('state',submission.state); end if;
  update public.code_submissions set state='running',execution_started_at=coalesce(execution_started_at,now()) where id=submission.id;
  select * into challenge from public.code_challenges where id=submission.challenge_id;
  select coalesce(jsonb_agg(jsonb_build_object('id',t.external_id,'args',t.args,'expected',t.expected,'visibility',t.visibility,'atol',t.atol) order by t.visibility,t.external_id),'[]') into tests
    from public.code_test_cases t where t.challenge_id=challenge.id and (submission.run_kind='submit' or t.visibility='visible');
  return jsonb_build_object('state','running','job_id',submission.id,'code',submission.code,'entrypoint',challenge.entrypoint,'language',challenge.language,
    'dependency_profile',case when challenge.dependency_profile='stdlib' then 'python-stdlib-v1' else challenge.dependency_profile end,'test_cases',tests);
end $$;

create function private.finish_debug_submission(p_user_id uuid,p_submission_id uuid,p_result jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare submission public.code_submissions%rowtype; challenge public.code_challenges%rowtype; result_status text; graded_outcome text;
  visible_count int; hidden_count int; visible_passed int; hidden_passed int; hidden_failed int; safe_visible jsonb; safe_result jsonb; item jsonb; count_items int;
begin
  select * into submission from public.code_submissions where id=p_submission_id and user_id=p_user_id;
  if not found then raise exception 'Submission unavailable' using errcode='42501'; end if;
  perform private.debug_lock(p_user_id,submission.challenge_id);
  select * into submission from public.code_submissions where id=p_submission_id and user_id=p_user_id for update;
  if submission.state in ('completed','failed') then return private.debug_submission_json(submission); end if;
  if submission.state<>'running' then raise exception 'Submission has not been claimed'; end if;
  select * into challenge from public.code_challenges where id=submission.challenge_id;
  result_status:=p_result->>'status';
  if result_status is null or result_status not in ('completed','timeout','error','runner_unavailable') then raise exception 'Invalid runner status'; end if;
  select count(*) filter(where visibility='visible'),count(*) filter(where visibility='hidden') into visible_count,hidden_count from public.code_test_cases where challenge_id=challenge.id;
  if submission.run_kind='run' then hidden_count:=0; end if;
  safe_visible:='[]'; hidden_passed:=0; hidden_failed:=0; visible_passed:=0;
  if result_status in ('completed','timeout') then
    if jsonb_typeof(p_result->'visible_results') is distinct from 'array' or jsonb_typeof(p_result->'hidden_summary') is distinct from 'object' then raise exception 'Invalid runner result shape'; end if;
    if jsonb_array_length(p_result->'visible_results')<>visible_count then raise exception 'Visible test count mismatch'; end if;
    select count(distinct x->>'id') into count_items from jsonb_array_elements(p_result->'visible_results') x;
    if count_items<>visible_count then raise exception 'Duplicate visible test results'; end if;
    for item in select value from jsonb_array_elements(p_result->'visible_results') loop
      if jsonb_typeof(item->'passed') is distinct from 'boolean' or item->>'status' is null or item->>'status' not in ('passed','failed','timeout','error') or ((item->>'passed')::boolean is distinct from (item->>'status'='passed')) then raise exception 'Invalid visible test result'; end if;
      if not exists(select 1 from public.code_test_cases t where t.challenge_id=challenge.id and t.visibility='visible' and t.external_id=item->>'id') then raise exception 'Unknown visible test result'; end if;
      if octet_length(coalesce((item->'actual')::text,''))>8192 then raise exception 'Visible test output too large'; end if;
      safe_visible:=safe_visible||jsonb_build_array(jsonb_build_object('id',item->>'id','passed',item->'passed','status',item->>'status','actual',item->'actual')||
        (select jsonb_build_object('args',t.args,'expected',t.expected) from public.code_test_cases t where t.challenge_id=challenge.id and t.visibility='visible' and t.external_id=item->>'id'));
    end loop;
    if coalesce(p_result->'hidden_summary'->>'passed','') !~ '^[0-9]{1,6}$' or coalesce(p_result->'hidden_summary'->>'failed','') !~ '^[0-9]{1,6}$' then raise exception 'Invalid hidden test counts'; end if;
    hidden_passed:=(p_result->'hidden_summary'->>'passed')::int; hidden_failed:=(p_result->'hidden_summary'->>'failed')::int;
    if hidden_passed+hidden_failed<>hidden_count then raise exception 'Hidden test count mismatch'; end if;
    select count(*) into visible_passed from jsonb_array_elements(safe_visible) x where (x->>'passed')::boolean;
  end if;
  safe_result:=jsonb_build_object('status',result_status,'visible_results',safe_visible,'hidden_summary',jsonb_build_object('passed',hidden_passed,'failed',hidden_failed));
  if result_status='timeout' then graded_outcome:='timeout';
  elsif result_status in ('runner_unavailable','error') then graded_outcome:='error';
  elsif visible_count=0 or visible_passed<>visible_count or hidden_failed>0 or (submission.run_kind='submit' and hidden_count=0) then graded_outcome:='failed';
  elsif submission.run_kind='run' then graded_outcome:=null;
  elsif exists(select 1 from public.debug_events where user_id=p_user_id and challenge_id=challenge.id and event_type='reveal') then graded_outcome:='solution_reviewed';
  elsif exists(select 1 from public.debug_events where user_id=p_user_id and challenge_id=challenge.id and event_type='hint') then graded_outcome:='assisted_pass';
  else graded_outcome:='independent_pass'; end if;
  update public.code_submissions set state=case when result_status in ('error','runner_unavailable','timeout') then 'failed'::public.submission_state else 'completed'::public.submission_state end,
    result_summary=safe_result,outcome=graded_outcome,completed_at=now() where id=submission.id returning * into submission;
  if submission.run_kind='submit' and result_status<>'runner_unavailable' and result_status<>'error' then
    if graded_outcome='independent_pass' then update public.review_items set state='reviewed' where user_id=p_user_id and challenge_id=challenge.id and source_type='debug';
    elsif graded_outcome is not null then perform private.enqueue_debug_review(p_user_id,challenge.activity_version_id,challenge.id,graded_outcome); end if;
    perform private.update_debug_progress(p_user_id,challenge.activity_version_id);
  end if;
  return private.debug_submission_json(submission);
end $$;

create function private.get_debug_summary(p_topic_id uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare learner uuid:=auth.uid(); challenges jsonb; counts jsonb;
begin
  if learner is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'concept_tag',c.concept_tag,'version',v.version_no,'archived',v.state='archived',
    'category',private.debug_category(learner,c.id),'starter_code',c.starter_code,'my_code',coalesce(d.code,(select s.code from public.code_submissions s where s.user_id=learner and s.challenge_id=c.id order by s.created_at desc limit 1),c.starter_code),
    'reference',case when exists(select 1 from public.debug_events where user_id=learner and challenge_id=c.id and event_type='reveal') then jsonb_build_object('correct_code',r.correct_code,'explanation',r.explanation) else null end,
    'history',coalesce((select jsonb_agg(private.debug_submission_json(s) order by s.created_at desc) from public.code_submissions s where s.user_id=learner and s.challenge_id=c.id),'[]')) order by v.version_no desc,c.external_id),'[]') into challenges
  from public.code_challenges c join public.activity_versions v on v.id=c.activity_version_id join public.code_references r on r.challenge_id=c.id
    left join public.code_drafts d on d.challenge_id=c.id and d.user_id=learner
  where v.topic_id=p_topic_id and v.type='debug' and (private.is_public_activity(v.id) or (v.state='archived' and
    (d.user_id is not null or exists(select 1 from public.code_submissions s where s.user_id=learner and s.challenge_id=c.id) or exists(select 1 from public.debug_events e where e.user_id=learner and e.challenge_id=c.id))));
  select jsonb_build_object('independent',count(*) filter(where x->>'category'='independent_pass'),'assisted',count(*) filter(where x->>'category'='assisted_pass'),
    'solution_viewed',count(*) filter(where x->>'category'='solution_reviewed'),'incomplete',count(*) filter(where x->>'category'='incomplete')) into counts from jsonb_array_elements(challenges) x;
  return jsonb_build_object('counts',counts,'challenges',challenges);
end $$;

create function public.admin_import_debug_csv(p_topic_id uuid,p_headers text[],p_rows jsonb,p_mode text,p_validate_only boolean default false) returns jsonb language sql security invoker set search_path=public as $$ select private.admin_import_debug_csv(p_topic_id,p_headers,p_rows,p_mode,p_validate_only) $$;
create function public.admin_publish_debug_activity(p_topic_id uuid) returns jsonb language sql security invoker set search_path=public as $$ select private.admin_publish_debug_activity(p_topic_id) $$;
create function public.get_debug_challenges(p_topic_id uuid) returns jsonb language sql security invoker set search_path=public as $$ select private.get_debug_challenges(p_topic_id) $$;
create function public.save_debug_draft(p_challenge_id uuid,p_code text) returns jsonb language sql security invoker set search_path=public as $$ select private.save_debug_draft(p_challenge_id,p_code) $$;
create function public.create_debug_submission(p_challenge_id uuid,p_request_id uuid,p_code text,p_run_kind public.run_kind) returns jsonb language sql security invoker set search_path=public as $$ select private.create_debug_submission(p_challenge_id,p_request_id,p_code,p_run_kind) $$;
create function public.get_debug_submission(p_submission_id uuid) returns jsonb language sql security invoker set search_path=public as $$ select private.get_debug_submission(p_submission_id) $$;
create function public.request_debug_hint(p_challenge_id uuid,p_level int) returns jsonb language sql security invoker set search_path=public as $$ select private.request_debug_hint(p_challenge_id,p_level) $$;
create function public.reveal_debug_solution(p_challenge_id uuid) returns jsonb language sql security invoker set search_path=public as $$ select private.reveal_debug_solution(p_challenge_id) $$;
create function public.get_debug_summary(p_topic_id uuid) returns jsonb language sql security invoker set search_path=public as $$ select private.get_debug_summary(p_topic_id) $$;
create function public.claim_debug_submission(p_user_id uuid,p_submission_id uuid) returns jsonb language sql security invoker set search_path=public as $$ select private.claim_debug_submission(p_user_id,p_submission_id) $$;
create function public.finish_debug_submission(p_user_id uuid,p_submission_id uuid,p_result jsonb) returns jsonb language sql security invoker set search_path=public as $$ select private.finish_debug_submission(p_user_id,p_submission_id,p_result) $$;

do $$ declare signature text; ns text; begin
  foreach signature in array array['admin_import_debug_csv(uuid,text[],jsonb,text,boolean)','admin_publish_debug_activity(uuid)','get_debug_challenges(uuid)','save_debug_draft(uuid,text)','create_debug_submission(uuid,uuid,text,public.run_kind)','get_debug_submission(uuid)','request_debug_hint(uuid,int)','reveal_debug_solution(uuid)','get_debug_summary(uuid)','claim_debug_submission(uuid,uuid)','finish_debug_submission(uuid,uuid,jsonb)'] loop
    foreach ns in array array['public','private'] loop
      execute format('revoke all on function %I.%s from public, anon, authenticated, service_role',ns,signature);
      if signature like 'claim_debug_submission%' or signature like 'finish_debug_submission%' then execute format('grant execute on function %I.%s to service_role',ns,signature);
      else execute format('grant execute on function %I.%s to authenticated',ns,signature); end if;
    end loop;
  end loop;
end $$;
revoke all on function private.debug_lock(uuid,uuid),private.live_debug_challenge(uuid),private.debug_submission_json(public.code_submissions),private.debug_category(uuid,uuid),private.update_debug_progress(uuid,uuid),private.enqueue_debug_review(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
