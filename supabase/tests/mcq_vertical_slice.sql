-- Execute only against an isolated seeded database; all fixtures roll back.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('f1000000-0000-4000-8000-000000000001','mcq-student@example.invalid','{}'),
 ('f1000000-0000-4000-8000-000000000002','mcq-other@example.invalid','{}'),
 ('f1000000-0000-4000-8000-000000000003','mcq-faculty@example.invalid','{}');
update public.profiles set role='admin' where id='f1000000-0000-4000-8000-000000000003';

set local role anon;
do $$ declare sample jsonb; begin
 sample := public.start_quiz_attempt('30000000-0000-4000-8000-000000000001');
 if not (sample->>'guest')::boolean or sample->>'id' is not null or jsonb_array_length(sample->'questions')<>2 or sample::text like '%correct_option%' then raise exception 'Unsafe guest sample'; end if;
 begin perform public.start_quiz_attempt('30000000-0000-4000-8000-000000000001','test'); raise exception 'Guest test accepted'; exception when insufficient_privilege then null; end;
 begin perform * from public.mcq_keys; raise exception 'Guest key access'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000001',true);
do $$ declare a jsonb; b jsonb; r jsonb; attempt uuid; first_q uuid; begin
 a := public.start_quiz_attempt('30000000-0000-4000-8000-000000000001','test');
 b := public.start_quiz_attempt('30000000-0000-4000-8000-000000000001','practice');
 if a->>'id'<>b->>'id' or a::text like '%correct_option%' then raise exception 'Attempt did not resume safely'; end if;
 attempt := (a->>'id')::uuid; first_q := (a->'questions'->0->>'id')::uuid;
 perform set_config('test.attempt',attempt::text,true);
 begin perform public.get_quiz_attempt_result(attempt); raise exception 'Early results leaked'; exception when insufficient_privilege then null; end;
 begin perform * from public.mcq_keys; raise exception 'Student key access'; exception when insufficient_privilege then null; end;
 begin perform public.admin_publish_quiz_activity('30000000-0000-4000-8000-000000000001'); raise exception 'Student publish'; exception when insufficient_privilege then null; end;
 perform public.save_quiz_answer(attempt,first_q,'1','high',true);
 if exists(select 1 from public.quiz_answers where attempt_id=attempt and committed_at is not null) then raise exception 'Save committed test answer'; end if;
 begin perform public.check_practice_answer(attempt,first_q); raise exception 'Test practice check accepted'; exception when raise_exception then if sqlerrm='Test practice check accepted' then raise; end if; end;
 r := public.submit_quiz_attempt(attempt);
 if (r->>'total')::int<>2 or (r->>'score')::int<>1 or jsonb_array_length(r->'concepts')<>2 or r->'questions'->0->>'explanation' is null then raise exception 'Incorrect test result: %',r; end if;
 if r<>public.submit_quiz_attempt(attempt) then raise exception 'Submit is not idempotent'; end if;
 if (select count(*) from public.review_items where last_attempt_id=attempt)<>1 or not exists(select 1 from public.activity_progress where state='completed') then raise exception 'Review/progress absent'; end if;
end $$;
select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000002',true);
do $$ declare a jsonb; feedback jsonb; resumed jsonb; attempt uuid; q uuid; begin
 begin perform public.get_quiz_attempt_result(current_setting('test.attempt')::uuid); raise exception 'Cross-user result exposed'; exception when insufficient_privilege then null; end;
 a:=public.start_quiz_attempt('30000000-0000-4000-8000-000000000001','practice'); attempt:=(a->>'id')::uuid; q:=(a->'questions'->0->>'id')::uuid;
 perform set_config('test.practice',attempt::text,true);
 perform public.save_quiz_answer(attempt,q,'0','high',false);
 feedback:=public.check_practice_answer(attempt,q);
 if (feedback->>'correct')::boolean or feedback->>'correct_option'<>'1' or not exists(select 1 from public.review_items where last_attempt_id=attempt and reason='confident_wrong') then raise exception 'Practice feedback wrong'; end if;
 if feedback<>public.check_practice_answer(attempt,q) then raise exception 'Practice retry inconsistent'; end if;
 begin perform public.save_quiz_answer(attempt,q,'1','high',false); raise exception 'Committed answer changed'; exception when raise_exception then if sqlerrm='Committed answer changed' then raise; end if; end;
 resumed:=public.start_quiz_attempt('30000000-0000-4000-8000-000000000001','practice',attempt);
 if resumed->'answers'->0->'feedback'<>feedback then raise exception 'Committed feedback not restored'; end if;
end $$;

select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000003',true);
do $$ declare headers text[]:=array['question_id','question','option_a','option_b','option_c','option_d','correct_option','explanation','concept_tag','difficulty','question_type'];
 topic uuid:='30000000-0000-4000-8000-000000000001'; good jsonb:='[["X1","Question?","A one","B two","C three","D four","A","Explanation","Test concept","easy","recall"]]';
 bad jsonb:='[["X2","Question?","A one","A one","C three","D four","E","Explanation","Test concept","impossible","wrong"]]'; report jsonb; draft uuid;
begin
 report:=public.admin_import_mcq_csv(topic,headers,good,'replace_draft',true);
 if not (report->>'ok')::boolean or report->>'draft_id' is not null then raise exception 'Validation changed draft'; end if;
 report:=public.admin_import_mcq_csv(topic,headers,good,'replace_draft'); draft:=(report->>'draft_id')::uuid;
 if not (report->>'ok')::boolean or (select count(*) from public.mcq_questions where activity_version_id=draft)<>1 then raise exception 'Valid import failed'; end if;
 report:=public.admin_import_mcq_csv(topic,headers,bad,'replace_draft');
 if (report->>'ok')::boolean or jsonb_array_length(report->'errors'->0->'errors')<3 or (select count(*) from public.mcq_questions where activity_version_id=draft)<>1 then raise exception 'Invalid import mutated draft: %',report; end if;
 report:=public.admin_import_mcq_csv(topic,headers,good,'append_draft'); if (report->>'ok')::boolean then raise exception 'Duplicate append accepted'; end if;
 report:=public.admin_import_mcq_csv(topic,headers,'[["X2","Second?","A","B","C","D","B","Explanation","Test concept","hard","application"]]','append_draft');
 if not (report->>'ok')::boolean or (select count(*) from public.mcq_questions where activity_version_id=draft)<>2 then raise exception 'Append failed'; end if;
 report:=public.admin_publish_quiz_activity(topic);
 if (report->>'version_id')::uuid<>draft or not exists(select 1 from public.activity_versions where id='50000000-0000-4000-8000-000000000001' and state='archived') then raise exception 'Publish did not archive old release'; end if;
 if not exists(select 1 from public.publish_events where topic_id=topic and action='publish') then raise exception 'Publish audit missing'; end if;
end $$;

select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000002',true);
do $$ declare a jsonb; r jsonb; begin
 a:=public.start_quiz_attempt('30000000-0000-4000-8000-000000000001','practice');
 if a->>'id'<>current_setting('test.practice') or a->'questions'->0->>'id'<>'60000000-0000-4000-8000-000000000001' then raise exception 'Archived attempt lost pinned questions'; end if;
 r:=public.submit_quiz_attempt(current_setting('test.practice')::uuid);
 if r->>'total'<>'2' then raise exception 'Archived attempt cannot grade'; end if;
 a:=public.start_quiz_attempt('30000000-0000-4000-8000-000000000001','test');
 if a->'questions'->0->>'question'<>'Question?' then raise exception 'New attempts do not use published draft'; end if;
end $$;
reset role;
rollback;
