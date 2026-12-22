-- Disposable database only. Exercise the actual RPCs as different database roles.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('f3000000-0000-4000-8000-000000000001','industry-student@example.invalid','{}'),
 ('f3000000-0000-4000-8000-000000000002','industry-other@example.invalid','{}'),
 ('f3000000-0000-4000-8000-000000000003','industry-faculty@example.invalid','{}');
update public.profiles set role='admin' where id='f3000000-0000-4000-8000-000000000003';
-- An empty draft intentionally makes the debug activity unready while its previous live release remains intact.
insert into public.activity_versions(id,topic_id,type,version_no) values ('f3000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000001','debug',2);

set local role anon;
do $$ declare t uuid:='30000000-0000-4000-8000-000000000001'; a jsonb; begin
  a:=public.get_public_case_study(t);
  if a->>'version_id'<>'50000000-0000-4000-8000-000000000003' or a->'read'<>'null'::jsonb or jsonb_array_length(a->'case_study'->'sources')<>1 then raise exception 'Public article projection incorrect'; end if;
  begin perform public.admin_get_publish_readiness(t); raise exception 'Anonymous readiness accepted'; exception when insufficient_privilege then null; end;
  begin perform public.admin_publish_topic_atomic(t,gen_random_uuid()); raise exception 'Anonymous publish accepted'; exception when insufficient_privilege then null; end;
  begin perform public.mark_case_study_read(t,(a->>'version_id')::uuid,true); raise exception 'Anonymous activity write accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','f3000000-0000-4000-8000-000000000001',true);
do $$ declare t uuid:='30000000-0000-4000-8000-000000000001'; v uuid:='50000000-0000-4000-8000-000000000003'; a jsonb; begin
  a:=public.mark_case_study_read(t,v,true);
  if not (a->>'read')::boolean or a->>'completed_at' is null or a<>public.mark_case_study_read(t,v,true) then raise exception 'Read status is not idempotent'; end if;
  if not (public.get_public_case_study(t)->>'read')::boolean then raise exception 'Saved read not returned'; end if;
  a:=public.mark_case_study_read(t,v,false);
  if (a->>'read')::boolean or a->>'completed_at' is not null or a<>public.mark_case_study_read(t,v,false) then raise exception 'Unread status is not idempotent'; end if;
  perform public.mark_case_study_read(t,v,true);
  begin perform public.admin_save_industry_draft(t,'{}','[]'); raise exception 'Student saved draft'; exception when insufficient_privilege then null; end;
  begin perform public.admin_publish_topic_atomic(t,gen_random_uuid()); raise exception 'Student published topic'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','f3000000-0000-4000-8000-000000000002',true);
do $$ begin
  if (public.get_public_case_study('30000000-0000-4000-8000-000000000001')->>'read')::boolean then raise exception 'Another learner inherited read state'; end if;
  if exists(select 1 from public.activity_progress) then raise exception 'Cross-user activity progress exposed'; end if;
end $$;

select set_config('request.jwt.claim.sub','f3000000-0000-4000-8000-000000000003',true);
do $$ declare t uuid:='30000000-0000-4000-8000-000000000001'; draft uuid; a jsonb; report jsonb; candidate jsonb;
  article jsonb:='{"title":"Private article release","sector":"Engineering","evidence_type":"documented","structured_body":{"summary":"A summary","problem":"A problem","architecture":"The architecture","implementation":"An implementation","alternatives":"Alternatives","limitations":"Limitations","reflection":"Reflect","read_minutes":7},"cover_path":"https://example.org/cover.png","alt_text":"Architecture diagram","reviewed_at":"2026-12-21"}';
  sources jsonb:='[{"title":"Second source","url":"https://example.org/b","published_at":"2026-10-01","accessed_at":"2026-12-12","position":2},{"title":"First source","url":"https://example.org/a","accessed_at":"2026-12-11","position":0}]';
begin
  begin perform public.admin_save_industry_draft(t,article,'[]'); raise exception 'Sourceless documented article accepted'; exception when raise_exception then if sqlerrm='Sourceless documented article accepted' then raise; end if; end;
  begin perform public.admin_save_industry_draft(t,article,'[{"title":"Bad","url":"javascript:alert(1)"}]'); raise exception 'Unsafe source accepted'; exception when raise_exception then if sqlerrm='Unsafe source accepted' then raise; end if; end;
  begin perform public.admin_save_industry_draft(t,article,'[{"title":"Bad","url":"https://"}]'); raise exception 'Malformed HTTP URL accepted'; exception when raise_exception then if sqlerrm='Malformed HTTP URL accepted' then raise; end if; end;
  a:=public.admin_save_industry_draft(t,article,sources); draft:=(a->>'version_id')::uuid;
  if draft='50000000-0000-4000-8000-000000000003'::uuid or a->'case_study'->'sources'->0->>'title'<>'First source' then raise exception 'Draft/version source order incorrect'; end if;
  if a->>'version_id'<>(public.admin_save_industry_draft(t,article,sources)->>'version_id') then raise exception 'Save did not update existing draft'; end if;
  perform set_config('test.industry_draft',draft::text,true);
  if public.get_public_case_study(t)->'case_study'->>'title'='Private article release' then raise exception 'Admin public reader leaked draft'; end if;
  report:=public.admin_get_publish_readiness(t);
  select value into candidate from jsonb_array_elements(report->'activities') where value->>'type'='industry';
  if not (report->'metadata'->>'valid')::boolean or not (candidate->>'ready')::boolean or candidate->'draft'->>'version_no'<>'2' or candidate->'live'->>'item_count'<>'1' then raise exception 'Readiness report incorrect: %',report; end if;
  if report::text like '%correct_option%' or report::text like '%correct_code%' or report::text like '%NB-D001-H%' then raise exception 'Readiness preview exposed protected answers/tests'; end if;
  begin update public.case_studies set title='tampered' where activity_version_id='50000000-0000-4000-8000-000000000003'; raise exception 'Direct published case mutation accepted'; exception when insufficient_privilege then null; end;
  insert into public.topic_versions(topic_id,version_no,title,summary,objectives,duration_seconds,status) values(t,2,'Naive Bayes revised','Revised summary','["Learn classification"]',600,'draft');
  begin
    perform public.admin_publish_topic_atomic(t,'f3000000-0000-4000-8000-000000000011',array['industry','debug']::public.activity_type[]);
    raise exception 'Invalid multi-activity release accepted';
  exception when raise_exception then if sqlerrm='Invalid multi-activity release accepted' then raise; end if; end;
  if (select live_metadata_version_id from public.topics where id=t)<>'40000000-0000-4000-8000-000000000001' or (select state from public.activity_versions where id=draft)<>'draft' or
     exists(select 1 from public.publish_events where request_id='f3000000-0000-4000-8000-000000000011') then raise exception 'Failure left partial publication'; end if;
end $$;
reset role;

set local role anon;
do $$ begin
  if exists(select 1 from public.case_studies where title='Private article release') or exists(select 1 from public.case_sources where url='https://example.org/a') then raise exception 'Anonymous direct draft read'; end if;
  if public.get_public_case_study('30000000-0000-4000-8000-000000000001')->'case_study'->>'title'='Private article release' then raise exception 'Anonymous RPC draft read'; end if;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','f3000000-0000-4000-8000-000000000003',true);
do $$ declare t uuid:='30000000-0000-4000-8000-000000000001'; draft uuid:=current_setting('test.industry_draft')::uuid; request uuid:='f3000000-0000-4000-8000-000000000012'; a jsonb; b jsonb; begin
  a:=public.admin_publish_topic_atomic(t,request,array['industry']::public.activity_type[]);
  b:=public.admin_publish_topic_atomic(t,request,array['industry']::public.activity_type[]);
  if a<>b or a->'activities'->0->>'version_id'<>draft::text or (select count(*) from public.publish_events where request_id=request)<>1 then raise exception 'Publish was not idempotent'; end if;
  if (select state from public.activity_versions where id='50000000-0000-4000-8000-000000000003')<>'archived' or (select state from public.activity_versions where id='50000000-0000-4000-8000-000000000001')<>'published' or (select state from public.activity_versions where id='f3000000-0000-4000-8000-000000000004')<>'draft' then raise exception 'Partial publish changed unselected versions'; end if;
  if (select status from public.topic_versions where id='40000000-0000-4000-8000-000000000001')<>'archived' or (select live_metadata_version_id from public.topics where id=t)::text<>a->>'metadata_version_id' then raise exception 'Metadata version not promoted atomically'; end if;
  begin perform public.admin_publish_topic_atomic(t,request,array['quiz']::public.activity_type[]); raise exception 'Request ID accepted different selection'; exception when insufficient_privilege then null; end;
  begin update public.publish_events set versions='{}' where request_id=request; raise exception 'Publish audit was mutable'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','f3000000-0000-4000-8000-000000000001',true);
do $$ declare t uuid:='30000000-0000-4000-8000-000000000001'; a jsonb; begin
  a:=public.get_public_case_study(t);
  if a->'case_study'->>'title'<>'Private article release' or a->'topic'->'metadata'->>'title'<>'Naive Bayes revised' or (a->>'read')::boolean then raise exception 'New release did not reset version-specific read status'; end if;
  if not exists(select 1 from public.activity_progress where activity_version_id='50000000-0000-4000-8000-000000000003' and state='completed') then raise exception 'Historical read state was lost'; end if;
  begin perform public.mark_case_study_read(t,'50000000-0000-4000-8000-000000000003',false); raise exception 'Archived article read state mutated'; exception when insufficient_privilege then null; end;
  perform public.mark_case_study_read(t,(a->>'version_id')::uuid,true);
end $$;
reset role;

set local role anon;
do $$ begin
  if public.get_public_case_study('30000000-0000-4000-8000-000000000001')->'case_study'->>'title'<>'Private article release' then raise exception 'New article not publicly readable'; end if;
  if exists(select 1 from public.case_studies where activity_version_id='50000000-0000-4000-8000-000000000003') then raise exception 'Archived case study publicly exposed'; end if;
end $$;
reset role;
rollback;
