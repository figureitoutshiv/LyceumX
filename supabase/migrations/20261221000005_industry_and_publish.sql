-- Publish and read-state changes share the same checked server entry points.
revoke create on schema public from public, anon, authenticated;
revoke insert,update,delete on public.activity_versions,public.case_studies,public.case_sources from authenticated;
drop policy admin_other_activity_write on public.activity_versions;
revoke insert,update on public.topics from authenticated;
grant insert (id,module_id,slug,position),update (module_id,slug,position) on public.topics to authenticated;
drop policy admin_content on public.topic_versions;
create policy admin_metadata_read on public.topic_versions for select to authenticated using (private.is_admin());
create policy admin_metadata_draft_write on public.topic_versions for all to authenticated
  using (private.is_admin() and status='draft') with check (private.is_admin() and status='draft');
revoke insert,update,delete on public.activity_progress from authenticated;
revoke insert (user_id,topic_id,activity_version_id,state,completed_at),update (state,completed_at) on public.activity_progress from authenticated;
revoke insert,update,delete on public.publish_events from public,anon,authenticated,service_role;
alter table public.publish_events add column request_id uuid;
create unique index publish_events_request_id_unique on public.publish_events(request_id) where request_id is not null;

create function private.valid_web_url(p_url text) returns boolean
language plpgsql immutable set search_path=public as $$
declare authority text; port_text text;
begin
  if p_url is null or p_url<>btrim(p_url) or strpos(p_url,chr(92))>0 or p_url ~ '[[:space:][:cntrl:]]' then return false; end if;
  if p_url !~* '^https?://(\[[0-9a-f:.]+\]|[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*)(:[0-9]{1,5})?([/?#].*)?$' then return false; end if;
  authority:=substring(p_url from '(?i)^https?://([^/?#]+)');
  port_text:=substring(authority from ':([0-9]{1,5})$');
  if port_text is not null and port_text::int>65535 then return false; end if;
  if left(authority,1)='[' then
    begin perform substring(authority from '^\[([^]]+)\]')::inet;
    exception when data_exception then return false; end;
  end if;
  return true;
end $$;

create function private.case_document(p_study_id uuid) returns jsonb
language sql stable set search_path=public as $$
  select to_jsonb(s)||jsonb_build_object('sources',coalesce((select jsonb_agg(to_jsonb(src) order by src.position,src.id)
    from public.case_sources src where src.case_study_id=s.id),'[]')) from public.case_studies s where s.id=p_study_id;
$$;

create function private.admin_save_industry_draft(p_topic_id uuid,p_case jsonb,p_sources jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare draft uuid; version_number int; study_id uuid; evidence public.evidence_type; body jsonb; cover text; reviewed timestamptz;
  source jsonb; row_no bigint; source_title text; source_url text; source_position int; published_date timestamptz; accessed_date timestamptz;
  normalized jsonb:='[]'; seen_urls text[]:='{}'; seen_positions int[]:='{}'; section text;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  if jsonb_typeof(p_case) is distinct from 'object' then raise exception 'Case study must be an object'; end if;
  if jsonb_typeof(p_case->'title') is distinct from 'string' or coalesce(btrim(p_case->>'title',E' \t\r\n'),'')='' then raise exception 'Case study title is required'; end if;
  if jsonb_typeof(p_case->'sector') is distinct from 'string' then raise exception 'Sector must be text'; end if;
  if p_case->>'evidence_type' is null or p_case->>'evidence_type' not in ('documented','illustrative') then raise exception 'Invalid evidence type'; end if;
  evidence:=(p_case->>'evidence_type')::public.evidence_type;
  body:=p_case->'structured_body';
  if jsonb_typeof(body) is distinct from 'object' then raise exception 'Structured body must be an object'; end if;
  foreach section in array array['summary','problem','architecture','implementation','alternatives','limitations','reflection'] loop
    if body ? section and jsonb_typeof(body->section)<>'string' then raise exception 'Article section % must be text',section; end if;
  end loop;
  if body ? 'read_minutes' then
    if jsonb_typeof(body->'read_minutes')<>'number' or (body->>'read_minutes') !~ '^[0-9]{1,3}$' then raise exception 'Read minutes must be an integer between 1 and 120'; end if;
    if (body->>'read_minutes')::int not between 1 and 120 then raise exception 'Read minutes must be an integer between 1 and 120'; end if;
  end if;
  cover:=nullif(btrim(p_case->>'cover_path'),'');
  if cover is not null and not private.valid_web_url(cover) then raise exception 'Cover URL must be a valid HTTP or HTTPS URL'; end if;
  if p_case ? 'alt_text' and jsonb_typeof(p_case->'alt_text') not in ('string','null') then raise exception 'Cover alt text must be text'; end if;
  begin reviewed:=nullif(p_case->>'reviewed_at','')::timestamptz;
  exception when data_exception then raise exception 'Invalid review date'; end;
  if reviewed is not null and not isfinite(reviewed) then raise exception 'Invalid review date'; end if;
  if jsonb_typeof(p_sources) is distinct from 'array' then raise exception 'Sources must be an array'; end if;
  if evidence='documented' and jsonb_array_length(p_sources)=0 then raise exception 'Documented case studies require at least one valid source'; end if;
  for source,row_no in select value,ordinality from jsonb_array_elements(p_sources) with ordinality loop
    if jsonb_typeof(source)<>'object' then raise exception 'Source % must be an object',row_no; end if;
    source_title:=btrim(source->>'title',E' \t\r\n'); source_url:=btrim(source->>'url');
    if jsonb_typeof(source->'title') is distinct from 'string' or coalesce(source_title,'')='' then raise exception 'Source % title is required',row_no; end if;
    if jsonb_typeof(source->'url') is distinct from 'string' or not private.valid_web_url(source_url) then raise exception 'Source % URL must be a valid HTTP or HTTPS URL',row_no; end if;
    if source_url=any(seen_urls) then raise exception 'Source % duplicates a URL',row_no; end if;
    seen_urls:=array_append(seen_urls,source_url);
    if source ? 'position' then
      if jsonb_typeof(source->'position')<>'number' or (source->>'position') !~ '^[0-9]{1,9}$' then raise exception 'Source % position must be a nonnegative integer',row_no; end if;
      source_position:=(source->>'position')::int;
    else source_position:=(row_no-1)::int; end if;
    if source_position=any(seen_positions) then raise exception 'Source % duplicates a position',row_no; end if;
    seen_positions:=array_append(seen_positions,source_position);
    begin
      published_date:=nullif(source->>'published_at','')::timestamptz;
      accessed_date:=coalesce(nullif(source->>'accessed_at','')::timestamptz,now());
    exception when data_exception then raise exception 'Source % has an invalid date',row_no; end;
    if (published_date is not null and not isfinite(published_date)) or not isfinite(accessed_date) then raise exception 'Source % has an invalid date',row_no; end if;
    normalized:=normalized||jsonb_build_array(jsonb_build_object('title',source_title,'url',source_url,'published_at',published_date,'accessed_at',accessed_date,'position',source_position));
  end loop;
  perform 1 from public.topics where id=p_topic_id for update;
  if not found then raise exception 'Topic not found'; end if;
  select id,version_no into draft,version_number from public.activity_versions where topic_id=p_topic_id and type='industry' and state='draft' order by version_no desc limit 1 for update;
  if draft is null then
    select coalesce(max(version_no),0)+1 into version_number from public.activity_versions where topic_id=p_topic_id and type='industry';
    insert into public.activity_versions(topic_id,type,version_no) values(p_topic_id,'industry',version_number) returning id into draft;
  end if;
  insert into public.case_studies(activity_version_id,title,sector,evidence_type,structured_body,cover_path,alt_text,reviewed_at)
    values(draft,btrim(p_case->>'title'),btrim(p_case->>'sector'),evidence,body,cover,coalesce(p_case->>'alt_text',''),reviewed)
    on conflict(activity_version_id) do update set title=excluded.title,sector=excluded.sector,evidence_type=excluded.evidence_type,structured_body=excluded.structured_body,
      cover_path=excluded.cover_path,alt_text=excluded.alt_text,reviewed_at=excluded.reviewed_at returning id into study_id;
  delete from public.case_sources where case_study_id=study_id;
  insert into public.case_sources(case_study_id,title,url,published_at,accessed_at,position)
    select study_id,x->>'title',x->>'url',(x->>'published_at')::timestamptz,(x->>'accessed_at')::timestamptz,(x->>'position')::int from jsonb_array_elements(normalized) x;
  return jsonb_build_object('version_id',draft,'version_no',version_number,'case_study',private.case_document(study_id));
end $$;

create function private.get_public_case_study(p_topic_id uuid) returns jsonb
language sql stable security definer set search_path=public as $$
  select jsonb_build_object('version_id',v.id,'version_no',v.version_no,'case_study',private.case_document(s.id),
    'topic',jsonb_build_object('id',t.id,'slug',t.slug,'course_slug',c.slug,'course_title',c.title,'metadata',to_jsonb(mv)),
    'read',case when auth.uid() is not null then coalesce(p.state='completed',false) end,'completed_at',p.completed_at)
  from public.activity_versions v join public.case_studies s on s.activity_version_id=v.id
    join public.topics t on t.id=v.topic_id join public.topic_versions mv on mv.id=t.live_metadata_version_id
    join public.modules m on m.id=t.module_id join public.courses c on c.id=m.course_id
    left join public.activity_progress p on p.activity_version_id=v.id and p.user_id=auth.uid()
  where v.topic_id=p_topic_id and v.type='industry' and private.is_public_activity(v.id);
$$;

create function private.mark_case_study_read(p_topic_id uuid,p_activity_version_id uuid,p_read boolean) returns jsonb
language plpgsql security definer set search_path=public as $$
declare learner uuid:=auth.uid(); new_state public.progress_state; progress public.activity_progress%rowtype;
begin
  if learner is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_read is null then raise exception 'Read status is required'; end if;
  perform 1 from public.topics where id=p_topic_id for share;
  if not exists(select 1 from public.activity_versions v join public.case_studies s on s.activity_version_id=v.id
    where v.id=p_activity_version_id and v.topic_id=p_topic_id and v.type='industry' and private.is_public_activity(v.id)) then
    raise exception 'This article is no longer the current published case study. Reload the article.' using errcode='42501';
  end if;
  new_state:=case when p_read then 'completed'::public.progress_state else 'not_started'::public.progress_state end;
  insert into public.activity_progress(user_id,topic_id,activity_version_id,state,completed_at)
    values(learner,p_topic_id,p_activity_version_id,new_state,case when p_read then now() end)
    on conflict(user_id,activity_version_id) do update set state=excluded.state,completed_at=excluded.completed_at
      where public.activity_progress.state is distinct from excluded.state;
  select * into progress from public.activity_progress where user_id=learner and activity_version_id=p_activity_version_id;
  return jsonb_build_object('read',progress.state='completed','completed_at',progress.completed_at);
end $$;

create function private.valid_mcq_release_key(p_options jsonb,p_type text,p_correct jsonb) returns boolean
language plpgsql immutable set search_path=public as $$
declare item jsonb; item_count int; seen int[]:='{}'; n int;
begin
  if jsonb_typeof(p_options) is distinct from 'array' then return false; end if;
  item_count:=jsonb_array_length(p_options);
  if item_count<2 or exists(select 1 from jsonb_array_elements(p_options) x where jsonb_typeof(x)<>'string' or btrim(x#>>'{}',E' \t\r\n')='') then return false; end if;
  if (select count(distinct lower(btrim(x))) from jsonb_array_elements_text(p_options) x)<>item_count then return false; end if;
  if p_type='single_choice' then
    if jsonb_typeof(p_correct) is distinct from 'number' or p_correct::text !~ '^[0-9]+$' then return false; end if;
    return p_correct::text::numeric<item_count;
  end if;
  if p_type<>'multiple_select' or jsonb_typeof(p_correct) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_correct)=0 then return false; end if;
  for item in select value from jsonb_array_elements(p_correct) loop
    if jsonb_typeof(item)<>'number' or item::text !~ '^[0-9]+$' then return false; end if;
    if item::text::numeric>=item_count then return false; end if;
    n:=item::text::int;
    if n=any(seen) then return false; end if;
    seen:=array_append(seen,n);
  end loop;
  return true;
end $$;

create function private.activity_version_report(p_version_id uuid) returns jsonb
language plpgsql stable set search_path=public as $$
declare version_row public.activity_versions%rowtype; study public.case_studies%rowtype; item_count int; errors text[]:='{}'; warnings text[]:='{}'; preview jsonb; section text;
begin
  if p_version_id is null then return null; end if;
  select * into version_row from public.activity_versions where id=p_version_id;
  if not found then return null; end if;
  if version_row.type='quiz' then
    select count(*),jsonb_build_object('questions',coalesce(jsonb_agg(jsonb_build_object('id',q.id,'external_id',q.external_id,'question',q.question,'options',q.options,
      'concept_tag',q.concept_tag,'difficulty',q.difficulty,'question_type',q.question_type,'code_snippet',q.code_snippet) order by q.external_id),'[]'))
      into item_count,preview from public.mcq_questions q where q.activity_version_id=version_row.id;
    if item_count=0 then errors:=array_append(errors,'Quiz contains no questions.'); end if;
    if exists(select 1 from public.mcq_questions q left join public.mcq_keys k on k.question_id=q.id where q.activity_version_id=version_row.id and
      (k.question_id is null or btrim(q.concept_tag,E' \t\r\n')='' or btrim(k.explanation,E' \t\r\n')='' or not private.valid_mcq_release_key(q.options,q.question_type,k.correct_option))) then errors:=array_append(errors,'One or more quiz questions have missing or invalid concept tags, answer keys or options.'); end if;
    if item_count between 1 and 2 then warnings:=array_append(warnings,'Guest sample contains fewer than three questions.'); end if;
  elsif version_row.type='debug' then
    select count(*),jsonb_build_object('challenges',coalesce(jsonb_agg(jsonb_build_object('id',c.id,'external_id',c.external_id,'title',c.title,'description',c.description,
      'starter_code',c.starter_code,'entrypoint',c.entrypoint,'difficulty',c.difficulty,'concept_tag',c.concept_tag,'hint_count',jsonb_array_length(c.hints_meta),
      'visible_test_count',(select count(*) from public.code_test_cases t where t.challenge_id=c.id and t.visibility='visible')) order by c.external_id),'[]'))
      into item_count,preview from public.code_challenges c where c.activity_version_id=version_row.id;
    if item_count=0 then errors:=array_append(errors,'Debug activity contains no challenges.'); end if;
    if exists(select 1 from public.code_challenges c left join public.code_references r on r.challenge_id=c.id where c.activity_version_id=version_row.id and
      (r.challenge_id is null or jsonb_array_length(r.hints) not between 1 and 3 or exists(select 1 from jsonb_array_elements(r.hints) h where jsonb_typeof(h)<>'string' or btrim(h#>>'{}',E' \t\r\n')='') or
       btrim(r.correct_code,E' \t\r\n')='' or btrim(r.explanation,E' \t\r\n')='' or btrim(c.starter_code,E' \t\r\n')='' or octet_length(r.correct_code)>32768 or octet_length(c.starter_code)>32768 or
       c.entrypoint !~ '^[A-Za-z_][A-Za-z0-9_]{0,127}$' or left(c.entrypoint,2)='__' or c.language<>'python' or c.dependency_profile not in ('python-stdlib-v1','stdlib') or
       not exists(select 1 from public.code_test_cases t where t.challenge_id=c.id and t.visibility='visible') or
       not exists(select 1 from public.code_test_cases t where t.challenge_id=c.id and t.visibility='hidden') or
       exists(select 1 from public.code_test_cases t where t.challenge_id=c.id and (jsonb_typeof(t.args) not in ('array','object') or t.atol>1000000)) or
       (select count(*) from public.code_test_cases t where t.challenge_id=c.id)>12)) then errors:=array_append(errors,'Every debugging challenge needs Python code, a reference, hints, and valid visible and hidden tests.'); end if;
  else
    select * into study from public.case_studies where activity_version_id=version_row.id;
    item_count:=case when study.id is null then 0 else 1 end;
    preview:=jsonb_build_object('case_study',private.case_document(study.id));
    if study.id is null then errors:=array_append(errors,'Industry case study is missing.');
    else
      if btrim(study.title,E' \t\r\n')='' or btrim(study.sector,E' \t\r\n')='' then errors:=array_append(errors,'Case study title and sector are required.'); end if;
      foreach section in array array['summary','problem','architecture','implementation'] loop
        if jsonb_typeof(study.structured_body->section) is distinct from 'string' or coalesce(btrim(study.structured_body->>section,E' \t\r\n'),'')='' then errors:=array_append(errors,format('Case study %s is required.',section)); end if;
      end loop;
      foreach section in array array['alternatives','limitations','reflection'] loop
        if jsonb_typeof(study.structured_body->section) is distinct from 'string' or coalesce(btrim(study.structured_body->>section,E' \t\r\n'),'')='' then warnings:=array_append(warnings,format('Case study %s is missing.',section)); end if;
      end loop;
      if study.cover_path is not null and (not private.valid_web_url(study.cover_path) or coalesce(btrim(study.alt_text,E' \t\r\n'),'')='') then errors:=array_append(errors,'A cover image needs a valid HTTP(S) URL and alt text.'); end if;
      if exists(select 1 from public.case_sources s where s.case_study_id=study.id and (btrim(s.title,E' \t\r\n')='' or not private.valid_web_url(s.url) or not isfinite(s.accessed_at) or (s.published_at is not null and not isfinite(s.published_at)))) then errors:=array_append(errors,'One or more sources have an invalid title, URL or date.'); end if;
      if study.evidence_type='documented' and not exists(select 1 from public.case_sources s where s.case_study_id=study.id and btrim(s.title,E' \t\r\n')<>'' and private.valid_web_url(s.url)) then errors:=array_append(errors,'Documented case studies require at least one valid source.'); end if;
      if study.evidence_type='illustrative' then warnings:=array_append(warnings,'This case study is illustrative.'); end if;
      if study.reviewed_at is null then warnings:=array_append(warnings,'No review date has been recorded.'); end if;
      if study.reviewed_at is not null and not isfinite(study.reviewed_at) then errors:=array_append(errors,'The case study review date is invalid.'); end if;
      if study.structured_body ? 'read_minutes' then
        if jsonb_typeof(study.structured_body->'read_minutes')<>'number' or study.structured_body->>'read_minutes' !~ '^[0-9]{1,3}$' then errors:=array_append(errors,'Read time must be an integer between 1 and 120 minutes.');
        elsif (study.structured_body->>'read_minutes')::int not between 1 and 120 then errors:=array_append(errors,'Read time must be an integer between 1 and 120 minutes.'); end if;
      end if;
    end if;
  end if;
  return jsonb_build_object('id',version_row.id,'version_no',version_row.version_no,'state',version_row.state,'item_count',item_count,'ready',cardinality(errors)=0,'blocking_errors',errors,'warnings',warnings,'preview',preview);
end $$;

create function private.admin_get_publish_readiness(p_topic_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare topic public.topics%rowtype; parent_course public.courses%rowtype; parent_module public.modules%rowtype;
  draft_metadata public.topic_versions%rowtype; live_metadata public.topic_versions%rowtype; metadata public.topic_versions%rowtype;
  metadata_errors text[]:='{}'; metadata_warnings text[]:='{}'; activity_type public.activity_type; draft_id uuid; live_id uuid;
  draft_report jsonb; live_report jsonb; candidate jsonb; activities jsonb:='[]'; ready_count int:=0;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  select * into topic from public.topics where id=p_topic_id;
  if not found then raise exception 'Topic not found'; end if;
  select * into parent_module from public.modules where id=topic.module_id;
  select * into parent_course from public.courses where id=parent_module.course_id;
  select * into draft_metadata from public.topic_versions where topic_id=topic.id and status='draft' order by version_no desc limit 1;
  select * into live_metadata from public.topic_versions where id=topic.live_metadata_version_id and topic_id=topic.id and status='published';
  if draft_metadata.id is not null then metadata:=draft_metadata;
  elsif live_metadata.id is not null then metadata:=live_metadata;
  else select * into metadata from public.topic_versions where topic_id=topic.id and status='published' order by version_no desc limit 1; end if;
  if parent_module.status is distinct from 'published' or parent_course.status is distinct from 'published' then metadata_errors:=array_append(metadata_errors,'The parent course and module must be published.'); end if;
  if metadata.id is null then metadata_errors:=array_append(metadata_errors,'Topic metadata is missing.');
  else
    if coalesce(btrim(metadata.title,E' \t\r\n'),'')='' or coalesce(btrim(metadata.summary,E' \t\r\n'),'')='' then metadata_errors:=array_append(metadata_errors,'Topic title and summary are required.'); end if;
    if jsonb_array_length(metadata.objectives)=0 or exists(select 1 from jsonb_array_elements(metadata.objectives) x where jsonb_typeof(x)<>'string' or btrim(x#>>'{}',E' \t\r\n')='') then metadata_errors:=array_append(metadata_errors,'Provide at least one nonempty learning objective.'); end if;
    if metadata.video_url is not null and btrim(metadata.video_url)<>'' and not private.valid_web_url(metadata.video_url) then metadata_errors:=array_append(metadata_errors,'Lecture URL must be a valid HTTP or HTTPS URL.'); end if;
    if coalesce(btrim(metadata.video_url),'')='' then metadata_warnings:=array_append(metadata_warnings,'No lecture video URL is available.'); end if;
    if metadata.duration_seconds=0 then metadata_warnings:=array_append(metadata_warnings,'Lecture duration is missing.'); end if;
  end if;
  foreach activity_type in array array['quiz','debug','industry']::public.activity_type[] loop
    select id into draft_id from public.activity_versions where topic_id=topic.id and type=activity_type and state in ('draft','ready') order by (state='draft') desc,version_no desc limit 1;
    select id into live_id from public.activity_versions where topic_id=topic.id and type=activity_type and state='published';
    draft_report:=private.activity_version_report(draft_id); live_report:=private.activity_version_report(live_id);
    candidate:=coalesce(draft_report,live_report);
    if coalesce((candidate->>'ready')::boolean,false) then ready_count:=ready_count+1; end if;
    activities:=activities||jsonb_build_array(jsonb_build_object('type',activity_type,'draft',draft_report,'live',live_report,
      'candidate_version_id',candidate->>'id','ready',coalesce((candidate->>'ready')::boolean,false),'blocking_errors',coalesce(candidate->'blocking_errors',jsonb_build_array('No draft or published activity.')),'warnings',coalesce(candidate->'warnings','[]')));
  end loop;
  return jsonb_build_object('topic_id',topic.id,'topic_slug',topic.slug,'topic_status',topic.status,'course_slug',parent_course.slug,'course_title',parent_course.title,'module_title',parent_module.title,
    'metadata',jsonb_build_object('draft',case when draft_metadata.id is not null then to_jsonb(draft_metadata) end,'live',case when live_metadata.id is not null then to_jsonb(live_metadata) end,
      'candidate',case when metadata.id is not null then to_jsonb(metadata) end,'valid',cardinality(metadata_errors)=0,'blocking_errors',metadata_errors,'warnings',metadata_warnings),
    'activities',activities,'can_publish',cardinality(metadata_errors)=0 and ready_count>0);
end $$;

create function private.admin_publish_topic_atomic(p_topic_id uuid,p_request_id uuid,p_activity_types public.activity_type[] default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare prior public.publish_events%rowtype; report jsonb; metadata_id uuid; requested public.activity_type[]; selected public.activity_type[];
  activity_type public.activity_type; activity jsonb; candidate jsonb; version_id uuid; archived_id uuid; old_metadata uuid; released jsonb:='[]'; result jsonb;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  if p_request_id is null then raise exception 'Publish request ID is required'; end if;
  if p_activity_types is not null then
    if cardinality(p_activity_types)=0 or array_position(p_activity_types,null::public.activity_type) is not null then raise exception 'Select at least one ready activity'; end if;
    select array_agg(distinct x order by x) into requested from unnest(p_activity_types) x;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('publish:'||p_request_id::text,0));
  select * into prior from public.publish_events where request_id=p_request_id;
  if found then
    if prior.admin_id is distinct from auth.uid() or prior.topic_id<>p_topic_id or prior.versions->'requested' is distinct from coalesce(to_jsonb(requested),'null'::jsonb) then
      raise exception 'Publish request ID already used' using errcode='42501';
    end if;
    return prior.versions->'result';
  end if;
  -- All import/save RPCs lock the topic first. Hold the same lock through validation and promotion.
  select live_metadata_version_id into old_metadata from public.topics where id=p_topic_id for update;
  if not found then raise exception 'Topic not found'; end if;
  perform 1 from public.modules m join public.topics t on t.module_id=m.id where t.id=p_topic_id for share of m;
  perform 1 from public.courses c join public.modules m on m.course_id=c.id join public.topics t on t.module_id=m.id where t.id=p_topic_id for share of c;
  perform 1 from public.topic_versions where topic_id=p_topic_id and status in ('draft','published') for update;
  perform 1 from public.activity_versions where topic_id=p_topic_id and state in ('draft','ready','published') for update;
  report:=private.admin_get_publish_readiness(p_topic_id);
  if not (report->'metadata'->>'valid')::boolean then raise exception 'Metadata is not ready: %',array_to_string(array(select jsonb_array_elements_text(report->'metadata'->'blocking_errors')),' '); end if;
  metadata_id:=(report->'metadata'->'candidate'->>'id')::uuid;
  if requested is null then
    select array_agg((a->>'type')::public.activity_type order by (a->>'type')::public.activity_type) into selected from jsonb_array_elements(report->'activities') a where (a->>'ready')::boolean;
  else selected:=requested; end if;
  if coalesce(cardinality(selected),0)=0 then raise exception 'Select at least one ready activity'; end if;
  -- Validate the whole selection before any release state is changed.
  foreach activity_type in array selected loop
    select value into activity from jsonb_array_elements(report->'activities') where value->>'type'=activity_type::text;
    if not coalesce((activity->>'ready')::boolean,false) then raise exception '% is not ready: %',activity_type,array_to_string(array(select jsonb_array_elements_text(activity->'blocking_errors')),' '); end if;
  end loop;
  foreach activity_type in array selected loop
    select value into activity from jsonb_array_elements(report->'activities') where value->>'type'=activity_type::text;
    candidate:=coalesce(nullif(activity->'draft','null'::jsonb),activity->'live');
    version_id:=(candidate->>'id')::uuid; archived_id:=null;
    if candidate->>'state' in ('draft','ready') then
      update public.activity_versions set state='archived' where topic_id=p_topic_id and type=activity_type and state='published' returning id into archived_id;
      update public.activity_versions set state='published',published_at=now() where id=version_id;
    end if;
    released:=released||jsonb_build_array(jsonb_build_object('type',activity_type,'version_id',version_id,'version_no',candidate->'version_no','item_count',candidate->'item_count','promoted',candidate->>'state' in ('draft','ready'),'archived_version_id',archived_id));
  end loop;
  update public.topic_versions set status='archived' where topic_id=p_topic_id and status='published' and id<>metadata_id;
  update public.topic_versions set status='published' where id=metadata_id and status='draft';
  update public.topics set status='published',live_metadata_version_id=metadata_id where id=p_topic_id;
  result:=jsonb_build_object('request_id',p_request_id,'topic_id',p_topic_id,'metadata_version_id',metadata_id,'previous_metadata_version_id',old_metadata,'activities',released);
  insert into public.publish_events(admin_id,topic_id,request_id,versions,action) values(auth.uid(),p_topic_id,p_request_id,jsonb_build_object('requested',coalesce(to_jsonb(requested),'null'::jsonb),'result',result),'publish');
  return result;
end $$;

-- Preserve Step 6/7 quick publish entry points, but route them through the atomic validator.
create or replace function private.admin_publish_quiz_activity(p_topic_id uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare released jsonb;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  perform 1 from public.topics where id=p_topic_id for update;
  if not exists(select 1 from public.activity_versions where topic_id=p_topic_id and type='quiz' and state in ('draft','ready')) then raise exception 'Import a quiz draft before publishing'; end if;
  released:=private.admin_publish_topic_atomic(p_topic_id,gen_random_uuid(),array['quiz']::public.activity_type[])->'activities'->0;
  return jsonb_build_object('version_id',released->'version_id','count',released->'item_count');
end $$;
create or replace function private.admin_publish_debug_activity(p_topic_id uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare released jsonb;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  perform 1 from public.topics where id=p_topic_id for update;
  if not exists(select 1 from public.activity_versions where topic_id=p_topic_id and type='debug' and state in ('draft','ready')) then raise exception 'Import a debugging draft before publishing'; end if;
  released:=private.admin_publish_topic_atomic(p_topic_id,gen_random_uuid(),array['debug']::public.activity_type[])->'activities'->0;
  return jsonb_build_object('version_id',released->'version_id','count',released->'item_count');
end $$;

-- Exposed wrappers use invoker rights; privileged code stays in the non-exposed schema.
create function public.admin_save_industry_draft(p_topic_id uuid,p_case jsonb,p_sources jsonb) returns jsonb language sql security invoker set search_path=public as $$ select private.admin_save_industry_draft(p_topic_id,p_case,p_sources) $$;
create function public.get_public_case_study(p_topic_id uuid) returns jsonb language sql stable security invoker set search_path=public as $$ select private.get_public_case_study(p_topic_id) $$;
create function public.mark_case_study_read(p_topic_id uuid,p_activity_version_id uuid,p_read boolean) returns jsonb language sql security invoker set search_path=public as $$ select private.mark_case_study_read(p_topic_id,p_activity_version_id,p_read) $$;
create function public.admin_get_publish_readiness(p_topic_id uuid) returns jsonb language sql stable security invoker set search_path=public as $$ select private.admin_get_publish_readiness(p_topic_id) $$;
create function public.admin_publish_topic_atomic(p_topic_id uuid,p_request_id uuid,p_activity_types public.activity_type[] default null) returns jsonb language sql security invoker set search_path=public as $$ select private.admin_publish_topic_atomic(p_topic_id,p_request_id,p_activity_types) $$;

do $$ declare signature text; ns text; begin
  foreach signature in array array['admin_save_industry_draft(uuid,jsonb,jsonb)','get_public_case_study(uuid)','mark_case_study_read(uuid,uuid,boolean)','admin_get_publish_readiness(uuid)','admin_publish_topic_atomic(uuid,uuid,public.activity_type[])'] loop
    foreach ns in array array['public','private'] loop
      execute format('revoke all on function %I.%s from public,anon,authenticated,service_role',ns,signature);
      execute format('grant execute on function %I.%s to authenticated',ns,signature);
      if signature like 'get_public_case_study%' then execute format('grant execute on function %I.%s to anon',ns,signature); end if;
    end loop;
  end loop;
end $$;
revoke all on function private.valid_web_url(text),private.case_document(uuid),private.valid_mcq_release_key(jsonb,text,jsonb),private.activity_version_report(uuid) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
