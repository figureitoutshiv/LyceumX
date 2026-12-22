-- Step 02: subject-alignment review for topic releases.
-- Faculty must review one combined preview and explicitly acknowledge a metadata
-- subject change while earlier live activities remain published.
begin;

create table public.release_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  metadata_version_id uuid not null references public.topic_versions(id) on delete cascade,
  note text not null check (btrim(note) <> '' and char_length(note) <= 2000),
  created_at timestamptz not null default now()
);
create index release_acknowledgements_topic_idx
  on public.release_acknowledgements(topic_id, metadata_version_id);
alter table public.release_acknowledgements enable row level security;
revoke all on public.release_acknowledgements from public, anon, authenticated, service_role;
grant select, insert on public.release_acknowledgements to authenticated;
create policy "Faculty read release acknowledgements" on public.release_acknowledgements
  for select to authenticated using (public.is_admin());
create policy "Faculty acknowledge releases" on public.release_acknowledgements
  for insert to authenticated with check (public.is_admin() and admin_id = (select auth.uid()));

-- One read model for the combined release review: metadata, objectives, quiz and
-- debugging concepts, the case title, retained live activities and warnings.
create function private.admin_release_alignment(p_topic_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare topic public.topics%rowtype;
  draft_metadata public.topic_versions%rowtype; live_metadata public.topic_versions%rowtype; candidate public.topic_versions%rowtype;
  activity_type public.activity_type; version_id uuid;
  retained text[]; warnings text[]:='{}'; subject_changed boolean;
  quiz_concepts jsonb:='[]'; debug_concepts jsonb:='[]'; case_title text;
  ack public.release_acknowledgements%rowtype;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  select * into topic from public.topics where id=p_topic_id;
  if not found then raise exception 'Topic not found'; end if;
  select * into draft_metadata from public.topic_versions
    where topic_id=topic.id and status='draft' order by version_no desc limit 1;
  select * into live_metadata from public.topic_versions
    where id=topic.live_metadata_version_id and topic_id=topic.id and status='published';
  if draft_metadata.id is not null then candidate:=draft_metadata; else candidate:=live_metadata; end if;
  subject_changed:=draft_metadata.id is not null and live_metadata.id is not null and
    (draft_metadata.title is distinct from live_metadata.title or draft_metadata.summary is distinct from live_metadata.summary);
  select coalesce(array_agg(type::text order by type::text),'{}') into retained
    from public.activity_versions where topic_id=topic.id and state='published';
  if subject_changed then
    warnings:=array_append(warnings,format('Topic metadata changed from "%s" to "%s". Confirm every activity still describes the same subject.',live_metadata.title,draft_metadata.title));
    if cardinality(retained)>0 then
      warnings:=array_append(warnings,format('Live activities are retained across this change: %s.',array_to_string(retained,', ')));
    end if;
  end if;
  foreach activity_type in array array['quiz','debug','industry']::public.activity_type[] loop
    select id into version_id from public.activity_versions
      where topic_id=topic.id and type=activity_type and state in ('draft','ready')
      order by (state='draft') desc, version_no desc limit 1;
    if version_id is null then
      select id into version_id from public.activity_versions
        where topic_id=topic.id and type=activity_type and state='published'
        order by version_no desc limit 1;
    end if;
    if activity_type='quiz' then
      select coalesce(jsonb_agg(distinct q.concept_tag order by q.concept_tag),'[]') into quiz_concepts
        from public.mcq_questions q where q.activity_version_id=version_id;
    elsif activity_type='debug' then
      select coalesce(jsonb_agg(distinct c.concept_tag order by c.concept_tag),'[]') into debug_concepts
        from public.code_challenges c where c.activity_version_id=version_id;
    else
      select title into case_title from public.case_studies where activity_version_id=version_id;
    end if;
  end loop;
  select * into ack from public.release_acknowledgements
    where admin_id=auth.uid() and topic_id=topic.id and metadata_version_id=candidate.id
    order by created_at desc limit 1;
  return jsonb_build_object(
    'topic_id',topic.id,'topic_slug',topic.slug,
    'metadata_version_id',candidate.id,'metadata_title',candidate.title,'metadata_summary',candidate.summary,
    'objectives',candidate.objectives,
    'live_metadata_version_id',live_metadata.id,'live_title',live_metadata.title,
    'subject_changed',subject_changed,'retained_activities',to_jsonb(retained),
    'quiz_concepts',quiz_concepts,'debug_concepts',debug_concepts,'case_title',case_title,
    'requires_acknowledgement',subject_changed and cardinality(retained)>0,
    'acknowledged',ack.id is not null,'acknowledgement_id',ack.id,'acknowledged_at',ack.created_at,
    'warnings',warnings);
end $$;

create function private.admin_acknowledge_release(p_topic_id uuid,p_note text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare topic public.topics%rowtype; metadata_id uuid; ack public.release_acknowledgements%rowtype;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  if btrim(coalesce(p_note,''))='' or char_length(p_note)>2000 then raise exception 'Provide a short review note (1-2000 characters)'; end if;
  select * into topic from public.topics where id=p_topic_id;
  if not found then raise exception 'Topic not found'; end if;
  select id into metadata_id from public.topic_versions where topic_id=topic.id and status='draft'
    order by version_no desc limit 1;
  metadata_id:=coalesce(metadata_id,topic.live_metadata_version_id);
  if metadata_id is null then raise exception 'Topic metadata is missing'; end if;
  select * into ack from public.release_acknowledgements
    where admin_id=auth.uid() and topic_id=topic.id and metadata_version_id=metadata_id
    order by created_at desc limit 1;
  if not found then
    insert into public.release_acknowledgements(admin_id,topic_id,metadata_version_id,note)
      values(auth.uid(),topic.id,metadata_id,btrim(p_note)) returning * into ack;
  end if;
  return jsonb_build_object('id',ack.id,'metadata_version_id',ack.metadata_version_id,'created_at',ack.created_at);
end $$;

-- Keep the atomic release, but require the reviewed acknowledgement and record it
-- on the publish event. All callers, including the quick publish entry points, pass here.
create or replace function private.admin_publish_topic_atomic(p_topic_id uuid,p_request_id uuid,p_activity_types public.activity_type[] default null) returns jsonb
language plpgsql security definer set search_path=public as $$
declare prior public.publish_events%rowtype; report jsonb; metadata_id uuid; requested public.activity_type[]; selected public.activity_type[];
  activity_type public.activity_type; activity jsonb; candidate jsonb; version_id uuid; archived_id uuid; old_metadata uuid; released jsonb:='[]'; result jsonb;
  alignment jsonb;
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
  alignment:=private.admin_release_alignment(p_topic_id);
  if coalesce((alignment->>'requires_acknowledgement')::boolean,false) and not coalesce((alignment->>'acknowledged')::boolean,false) then
    raise exception 'Review and acknowledge the subject change before publishing' using errcode='42501';
  end if;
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
  insert into public.publish_events(admin_id,topic_id,request_id,versions,action) values(auth.uid(),p_topic_id,p_request_id,jsonb_build_object('requested',coalesce(to_jsonb(requested),'null'::jsonb),'acknowledgement_id',alignment->'acknowledgement_id','result',result),'publish');
  return result;
end $$;

create function public.admin_release_alignment(p_topic_id uuid) returns jsonb
language sql stable security invoker set search_path=public as $$ select private.admin_release_alignment(p_topic_id) $$;
create function public.admin_acknowledge_release(p_topic_id uuid,p_note text) returns jsonb
language sql security invoker set search_path=public as $$ select private.admin_acknowledge_release(p_topic_id,p_note) $$;

do $$ declare signature text; ns text; begin
  foreach signature in array array['admin_release_alignment(uuid)','admin_acknowledge_release(uuid,text)','admin_publish_topic_atomic(uuid,uuid,public.activity_type[])'] loop
    foreach ns in array array['public','private'] loop
      execute format('revoke all on function %I.%s from public,anon,authenticated,service_role',ns,signature);
      execute format('grant execute on function %I.%s to authenticated',ns,signature);
    end loop;
  end loop;
end $$;

commit;
notify pgrst,'reload schema';
