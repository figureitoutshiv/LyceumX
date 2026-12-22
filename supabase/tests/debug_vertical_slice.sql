-- Run in a disposable seeded database. The test uses the trusted completion RPC to
-- simulate the runner contract; no fixture or learner code is executed by PostgreSQL.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('f2000000-0000-4000-8000-000000000001','debug-a@example.invalid','{}'),
 ('f2000000-0000-4000-8000-000000000002','debug-b@example.invalid','{}'),
 ('f2000000-0000-4000-8000-000000000003','debug-c@example.invalid','{}'),
 ('f2000000-0000-4000-8000-000000000004','debug-admin@example.invalid','{}');
update public.profiles set role='admin' where id='f2000000-0000-4000-8000-000000000004';

set local role anon;
do $$ begin
  begin perform * from public.code_references; raise exception 'Anonymous reference exposed'; exception when insufficient_privilege then null; end;
  if exists(select 1 from public.code_test_cases where visibility='hidden') then raise exception 'Anonymous hidden tests exposed'; end if;
  begin perform public.get_debug_challenges('30000000-0000-4000-8000-000000000001'); raise exception 'Anonymous lab accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000001',true);
do $$ declare c uuid:='70000000-0000-4000-8000-000000000001'; topic uuid:='30000000-0000-4000-8000-000000000001'; j jsonb; a jsonb; b jsonb; begin
  j:=public.get_debug_challenges(topic);
  if jsonb_array_length(j)<>1 or jsonb_array_length(j->0->'visible_tests')<>2 or j::text like '%correct_code%' or j::text like '%NB-D001-H%' or j::text like '%Add alpha%' or j->0->'visible_tests'->0 ? 'args' then raise exception 'Unsafe public challenge projection'; end if;
  if (public.get_debug_summary(topic)->'challenges'->0->'reference')<>'null'::jsonb then raise exception 'Reference exposed before reveal'; end if;
  begin perform * from public.code_references; raise exception 'Student reference exposed'; exception when insufficient_privilege then null; end;
  if exists(select 1 from public.code_test_cases where visibility='hidden') then raise exception 'Student hidden tests exposed'; end if;
  begin perform public.claim_debug_submission(auth.uid(),c); raise exception 'Student claimed runner payload'; exception when insufficient_privilege then null; end;
  begin perform public.finish_debug_submission(auth.uid(),c,'{}'); raise exception 'Student finished submission'; exception when insufficient_privilege then null; end;
  begin insert into public.debug_events(user_id,challenge_id,event_type,event_value) values(auth.uid(),c,'reveal','{}'); raise exception 'Student forged reveal'; exception when insufficient_privilege then null; end;
  begin perform public.admin_publish_debug_activity(topic); raise exception 'Student published draft'; exception when insufficient_privilege then null; end;
  perform public.save_debug_draft(c,'my fix');
  if public.get_debug_challenges(topic)->0->>'draft'<>'my fix' then raise exception 'Draft did not persist'; end if;
  a:=public.create_debug_submission(c,'f2000000-0000-4000-8000-000000000011','my fix','run');
  b:=public.create_debug_submission(c,'f2000000-0000-4000-8000-000000000011','my fix','run');
  if a<>b or a->>'state'<>'queued' then raise exception 'Run was not idempotently queued'; end if;
  perform set_config('test.run',a->>'id',true);
end $$;
reset role;

set local role service_role;
do $$ declare j jsonb; r jsonb; learner uuid:='f2000000-0000-4000-8000-000000000001'; sid uuid:=current_setting('test.run')::uuid; begin
  j:=public.claim_debug_submission(learner,sid);
  if j->>'state'<>'running' or jsonb_array_length(j->'test_cases')<>2 or j::text like '%NB-D001-H%' then raise exception 'Run received hidden fixtures'; end if;
  r:=public.finish_debug_submission(learner,sid,'{"status":"completed","visible_results":[{"id":"NB-D001-V01","passed":true,"status":"passed","actual":-2.708},{"id":"NB-D001-V02","passed":true,"status":"passed","actual":-1.322}],"hidden_summary":{"passed":0,"failed":0}}');
  if r->>'state'<>'completed' or r->>'outcome' is not null then raise exception 'Visible run incorrectly awarded completion: %',r; end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000001',true);
do $$ declare a jsonb; c uuid:='70000000-0000-4000-8000-000000000001'; begin
  a:=public.create_debug_submission(c,'f2000000-0000-4000-8000-000000000012','my fix','submit'); perform set_config('test.submit',a->>'id',true);
  if exists(select 1 from public.activity_progress where state='completed') then raise exception 'Visible run completed the activity'; end if;
end $$;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000002',true);
do $$ declare c uuid:='70000000-0000-4000-8000-000000000001'; a jsonb; h jsonb; begin
  begin perform public.get_debug_submission(current_setting('test.submit')::uuid); raise exception 'Cross-user submission exposed'; exception when insufficient_privilege then null; end;
  begin perform public.request_debug_hint(c,2); raise exception 'Skipped hint accepted'; exception when raise_exception then if sqlerrm='Skipped hint accepted' then raise; end if; end;
  h:=public.request_debug_hint(c,1);
  if h->>'level'<>'1' or h->>'text' is null or h<>public.request_debug_hint(c,1) then raise exception 'Hint did not unlock idempotently'; end if;
  if (select count(*) from public.debug_events where event_type='hint')<>1 then raise exception 'Duplicate hint event'; end if;
  a:=public.create_debug_submission(c,'f2000000-0000-4000-8000-000000000013','assisted fix','submit'); perform set_config('test.assisted',a->>'id',true);
end $$;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000003',true);
do $$ declare c uuid:='70000000-0000-4000-8000-000000000001'; topic uuid:='30000000-0000-4000-8000-000000000001'; a jsonb; r jsonb; begin
  r:=public.reveal_debug_solution(c);
  if r->>'correct_code' is null or r<>public.reveal_debug_solution(c) or (select count(*) from public.debug_events where event_type='reveal')<>1 then raise exception 'Reveal failed or duplicated'; end if;
  if public.get_debug_summary(topic)->'challenges'->0->'reference'<>r then raise exception 'Authorized reference missing from summary'; end if;
  a:=public.create_debug_submission(c,'f2000000-0000-4000-8000-000000000014','revealed fix','submit'); perform set_config('test.revealed',a->>'id',true);
end $$;
reset role;

set local role service_role;
do $$ declare j jsonb; r jsonb; learner uuid; sid uuid; label text;
  result jsonb:='{"status":"completed","visible_results":[{"id":"NB-D001-V01","passed":true,"status":"passed","actual":-2.708},{"id":"NB-D001-V02","passed":true,"status":"passed","actual":-1.322}],"hidden_summary":{"passed":2,"failed":0,"args":"private-canary"}}';
begin
  for learner,sid,label in values
    ('f2000000-0000-4000-8000-000000000001'::uuid,current_setting('test.submit')::uuid,'independent_pass'),
    ('f2000000-0000-4000-8000-000000000002'::uuid,current_setting('test.assisted')::uuid,'assisted_pass'),
    ('f2000000-0000-4000-8000-000000000003'::uuid,current_setting('test.revealed')::uuid,'solution_reviewed') loop
    j:=public.claim_debug_submission(learner,sid);
    if jsonb_array_length(j->'test_cases')<>4 then raise exception 'Submit missing hidden tests'; end if;
    r:=public.finish_debug_submission(learner,sid,result);
    if r->>'outcome'<>label or r::text like '%private-canary%' or r<>public.finish_debug_submission(learner,sid,result) then raise exception 'Incorrect or non-idempotent result: %',r; end if;
  end loop;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000002',true);
do $$ declare summary jsonb; begin
  summary:=public.get_debug_summary('30000000-0000-4000-8000-000000000001');
  if summary->'counts'->>'assisted'<>'1' or summary->'challenges'->0->'reference'<>'null'::jsonb or not exists(select 1 from public.review_items where reason='assisted_pass') or not exists(select 1 from public.activity_progress where state='completed') then raise exception 'Assisted progress or privacy incorrect'; end if;
end $$;

select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000004',true);
do $$ declare topic uuid:='30000000-0000-4000-8000-000000000001'; draft uuid; report jsonb; row_data jsonb;
 headers text[]:=array['challenge_id','title','problem_description','errored_code','correct_code','language','dependency_profile','entrypoint','difficulty','bug_type','concept_tag','hint_1','test_cases','solution_explanation'];
 cases text:='[{"id":"v","args":[1],"expected":2,"visibility":"visible"},{"id":"h","args":[5],"expected":6,"visibility":"hidden","atol":0.001}]';
begin
 row_data:=jsonb_build_array('D-NEW','New debugging challenge','Repair the increment.',E'def increment(x):\n    return x',E'def increment(x):\n    return x+1','python','python-stdlib-v1','increment','easy','logic','Arithmetic','Add one.',cases,'Increment by one.');
 report:=public.admin_import_debug_csv(topic,headers,jsonb_build_array(row_data),'replace_draft',true);
 if not (report->>'ok')::boolean or report->>'draft_id' is not null then raise exception 'Import preview altered draft: %',report; end if;
 report:=public.admin_import_debug_csv(topic,headers,jsonb_build_array(row_data),'replace_draft'); draft:=(report->>'draft_id')::uuid;
 if not (report->>'ok')::boolean or (select count(*) from public.code_challenges where activity_version_id=draft)<>1 then raise exception 'Valid import failed: %',report; end if;
 report:=public.admin_import_debug_csv(topic,headers,jsonb_build_array(jsonb_set(row_data,'{12}',to_jsonb('[]'::text))),'replace_draft');
 if (report->>'ok')::boolean or (select count(*) from public.code_challenges where activity_version_id=draft)<>1 then raise exception 'Invalid import changed draft'; end if;
 report:=public.admin_import_debug_csv(topic,headers,jsonb_build_array(row_data),'append_draft'); if (report->>'ok')::boolean then raise exception 'Duplicate append accepted'; end if;
 report:=public.admin_import_debug_csv(topic,headers,jsonb_build_array(jsonb_set(row_data,'{0}',to_jsonb('D-SECOND'::text))),'append_draft');
 if not (report->>'ok')::boolean or (select count(*) from public.code_challenges where activity_version_id=draft)<>2 then raise exception 'Append failed'; end if;
 report:=public.admin_publish_debug_activity(topic);
 if (report->>'version_id')::uuid<>draft or not exists(select 1 from public.activity_versions where id='50000000-0000-4000-8000-000000000002' and state='archived') then raise exception 'Publication did not archive the old release'; end if;
end $$;

select set_config('request.jwt.claim.sub','f2000000-0000-4000-8000-000000000001',true);
do $$ declare topic uuid:='30000000-0000-4000-8000-000000000001'; j jsonb; a jsonb; begin
  j:=public.get_debug_challenges(topic);
  if jsonb_array_length(j)<>2 or j::text like '%NB-D001%' then raise exception 'New release unavailable'; end if;
  if public.get_debug_summary(topic)->'counts'->>'independent'<>'1' then raise exception 'Historical pass lost during publish'; end if;
  a:=public.create_debug_submission((j->0->>'id')::uuid,'f2000000-0000-4000-8000-000000000015','new fix','submit');
  perform set_config('test.unavailable',a->>'id',true);
end $$;
reset role;
set local role service_role;
do $$ declare learner uuid:='f2000000-0000-4000-8000-000000000001'; sid uuid:=current_setting('test.unavailable')::uuid; r jsonb; begin
  perform public.claim_debug_submission(learner,sid);
  r:=public.finish_debug_submission(learner,sid,'{"status":"runner_unavailable","visible_results":[],"hidden_summary":{"passed":0,"failed":0}}');
  if r->>'state'<>'failed' or r->>'outcome'<>'error' or r->'result'->>'status'<>'runner_unavailable' then raise exception 'Unavailable runner did not fail closed'; end if;
end $$;
reset role;
rollback;
