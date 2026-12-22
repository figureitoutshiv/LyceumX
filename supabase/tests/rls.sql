-- Run after migrations and seed as the database owner in a disposable database.
-- Everything created by these checks is rolled back.
begin;

do $$
begin
  if (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
      and c.relname in ('profiles','courses','modules','topics','topic_versions','activity_versions',
        'mcq_questions','mcq_keys','quiz_attempts','quiz_answers','code_challenges','code_references',
        'code_test_cases','code_drafts','code_submissions','debug_events','case_studies','case_sources',
        'activity_progress','review_items','import_batches','publish_events')) <> 22 then
    raise exception 'All 22 tables must have RLS';
  end if;
end $$;

insert into auth.users(id, email, raw_user_meta_data) values
  ('f0000000-0000-4000-8000-000000000001', 'student@example.invalid', '{"display_name":"Student","role":"admin"}'),
  ('f0000000-0000-4000-8000-000000000002', 'other@example.invalid', '{"display_name":"Other"}'),
  ('f0000000-0000-4000-8000-000000000003', 'faculty@example.invalid', '{"display_name":"Faculty"}');
update public.profiles set role = 'admin' where id = 'f0000000-0000-4000-8000-000000000003';

insert into public.topic_versions(id, topic_id, version_no, title, status)
values ('f0000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000001', 2, 'Private draft', 'draft');
insert into public.quiz_attempts(id, user_id, activity_version_id, mode)
values
  ('f0000000-0000-4000-8000-000000000005', 'f0000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'test'),
  ('f0000000-0000-4000-8000-000000000006', 'f0000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 'test');
insert into public.code_drafts (user_id, challenge_id, code) values
  ('f0000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'student code'),
  ('f0000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000001', 'private code');
insert into public.code_submissions (user_id, challenge_id, request_id, code, run_kind) values
  ('f0000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000007', 'own run', 'run'),
  ('f0000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000008', 'private run', 'run');
insert into public.debug_events (user_id, challenge_id, event_type) values
  ('f0000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', 'opened'),
  ('f0000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000001', 'opened');
insert into public.activity_progress (user_id, topic_id, activity_version_id) values
  ('f0000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001'),
  ('f0000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001');
insert into public.review_items (user_id, source_type, source_version_id, question_id, reason, last_attempt_id) values
  ('f0000000-0000-4000-8000-000000000001', 'quiz', '50000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', 'own review', 'f0000000-0000-4000-8000-000000000005'),
  ('f0000000-0000-4000-8000-000000000002', 'quiz', '50000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', 'private review', 'f0000000-0000-4000-8000-000000000006');

set local role anon;
do $$
begin
  if (select count(*) from public.topics where slug in ('naive-bayes','logistic-regression')) <> 2
    or (select count(*) from public.activity_versions where topic_id in ('30000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002')) <> 4
    or exists (select 1 from public.topic_versions where title = 'Private draft')
    or (select count(*) from public.code_test_cases where challenge_id = '70000000-0000-4000-8000-000000000001') <> 2
    or exists (select 1 from public.code_test_cases where visibility = 'hidden')
    or (select item_count from public.catalog_activity_counts() where activity_version_id = '50000000-0000-4000-8000-000000000001') <> 2
    or exists (select 1 from public.catalog_activity_counts() where activity_version_id = '50000000-0000-4000-8000-000000000005')
  then raise exception 'Public catalog policy failed'; end if;
  begin
    perform * from public.mcq_keys;
    raise exception 'Anonymous answer keys were exposed';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.code_references;
    raise exception 'Anonymous reference code was exposed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
begin
  if public.is_admin() or (select role from public.profiles where id = auth.uid()) <> 'student'
    or (select count(*) from public.profiles) <> 1
    or (select count(*) from public.quiz_attempts) <> 1
    or (select count(*) from public.code_drafts) <> 1
    or (select count(*) from public.code_submissions) <> 1
    or (select count(*) from public.debug_events) <> 1
    or (select count(*) from public.activity_progress) <> 1
    or (select count(*) from public.review_items) <> 1
    or exists (select 1 from public.topic_versions where title = 'Private draft')
  then raise exception 'Student ownership or role policy failed'; end if;
  update public.profiles set display_name = 'Updated student' where id = auth.uid();
  if (select display_name from public.profiles where id = auth.uid()) <> 'Updated student' then
    raise exception 'Student profile update failed';
  end if;
  begin
    update public.profiles set role = 'admin' where id = auth.uid();
    raise exception 'Student was able to self-promote';
  exception when insufficient_privilege then null; end;
  begin
    update public.activity_progress set state = 'completed', completed_at = now()
      where user_id = auth.uid() and activity_version_id = '50000000-0000-4000-8000-000000000001';
    raise exception 'Direct progress write bypassed the RPC';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.activity_progress where state = 'completed') then
    raise exception 'Student was able to forge quiz completion';
  end if;
  perform public.mark_case_study_read('30000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000003',true);
  update public.review_items set state = 'reviewed' where user_id = auth.uid();
  if not exists (select 1 from public.review_items where state = 'reviewed') then
    raise exception 'Student could not update own review';
  end if;
  begin
    update public.code_submissions set state = 'completed' where user_id = auth.uid();
    raise exception 'Student was able to forge sandbox completion';
  exception when insufficient_privilege then null; end;
  begin
    update public.quiz_attempts set score = 100 where user_id = auth.uid();
    raise exception 'Student was able to forge a score';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.quiz_attempts (user_id, activity_version_id, mode)
    values ('f0000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 'test');
    raise exception 'Cross-user attempt was accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.quiz_answers (attempt_id, question_id, selected_option)
    values ('f0000000-0000-4000-8000-000000000005', '60000000-0000-4000-8000-000000000001', '1');
    raise exception 'Direct quiz answer write bypassed the RPC';
  exception when insufficient_privilege then null; end;
  begin
    update public.quiz_answers set correct = true where attempt_id = 'f0000000-0000-4000-8000-000000000005';
    raise exception 'Student was able to forge answer correctness';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.quiz_answers (attempt_id, question_id, selected_option)
    values ('f0000000-0000-4000-8000-000000000005', '60000000-0000-4000-8000-000000000003', '0');
    raise exception 'Cross-release answer was accepted';
  exception when insufficient_privilege or check_violation then null; end;
  begin
    perform * from public.mcq_keys;
    raise exception 'Student answer keys were exposed';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.code_references;
    raise exception 'Student reference code was exposed';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.code_test_cases where visibility = 'hidden') then
    raise exception 'Student hidden tests were exposed';
  end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
begin
  if not public.is_admin() or not exists (select 1 from public.topic_versions where title = 'Private draft') then
    raise exception 'Faculty draft visibility failed';
  end if;
  update public.topic_versions set title = 'Edited draft' where title = 'Private draft';
  if not exists (select 1 from public.topic_versions where title = 'Edited draft') then
    raise exception 'Faculty draft update failed';
  end if;
  begin
    perform * from public.mcq_keys;
    raise exception 'Faculty browser answer keys were exposed';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.code_test_cases where visibility = 'hidden') then
    raise exception 'Faculty browser hidden tests were exposed';
  end if;
  begin
    insert into public.code_test_cases(challenge_id, external_id, args, expected, visibility)
    values ('70000000-0000-4000-8000-000000000001', 'forbidden-hidden', '[]', '0', 'hidden');
    raise exception 'Faculty browser inserted hidden tests';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role service_role;
do $$
begin
  if (select count(*) from public.mcq_keys where question_id in ('60000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002')) <> 2
    or not exists (select 1 from public.code_references where challenge_id = '70000000-0000-4000-8000-000000000001')
    or (select count(*) from public.code_test_cases where challenge_id = '70000000-0000-4000-8000-000000000001' and visibility = 'hidden') <> 2
  then raise exception 'Trusted server could not access grading data'; end if;
end $$;
reset role;
rollback;
