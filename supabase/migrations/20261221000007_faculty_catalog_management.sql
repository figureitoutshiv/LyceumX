-- Catalog structure changes are checked on the server. Published content and
-- learner history remain versioned when a catalog entry is archived.
create function private.catalog_topic_deletable(p_id uuid) returns boolean
language sql stable set search_path=public as $$
  select exists(select 1 from public.topics t where t.id=p_id and t.status='draft' and t.live_metadata_version_id is null)
    and not exists(select 1 from public.topic_versions v where v.topic_id=p_id and v.status<>'draft')
    and not exists(select 1 from public.activity_versions v where v.topic_id=p_id and v.state not in ('draft','ready'))
    and not exists(select 1 from public.publish_events e where e.topic_id=p_id)
    and not exists(select 1 from public.quiz_attempts a join public.activity_versions v on v.id=a.activity_version_id where v.topic_id=p_id)
    and not exists(select 1 from public.activity_progress p where p.topic_id=p_id)
    and not exists(select 1 from public.review_items r join public.activity_versions v on v.id=r.source_version_id where v.topic_id=p_id)
    and not exists(select 1 from public.code_drafts d join public.code_challenges c on c.id=d.challenge_id
      join public.activity_versions v on v.id=c.activity_version_id where v.topic_id=p_id)
    and not exists(select 1 from public.code_submissions s join public.code_challenges c on c.id=s.challenge_id
      join public.activity_versions v on v.id=c.activity_version_id where v.topic_id=p_id)
    and not exists(select 1 from public.debug_events e join public.code_challenges c on c.id=e.challenge_id
      join public.activity_versions v on v.id=c.activity_version_id where v.topic_id=p_id);
$$;
revoke all on function private.catalog_topic_deletable(uuid) from public,anon,authenticated,service_role;

create function private.admin_get_catalog_structure() returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare result jsonb;
begin
  if not coalesce(public.is_admin(),false) then raise exception 'Faculty access required' using errcode='42501'; end if;
  select jsonb_build_object(
    'courses',coalesce((select jsonb_agg(to_jsonb(c) order by c.position,c.title) from public.courses c),'[]'),
    'modules',coalesce((select jsonb_agg(to_jsonb(m) order by m.position,m.title) from public.modules m),'[]'),
    'topics',coalesce((select jsonb_agg(jsonb_build_object(
      'id',t.id,'module_id',t.module_id,'slug',t.slug,'position',t.position,'status',t.status,
      'metadata',case when v.id is null then null else to_jsonb(v) end,
      'has_activities',exists(select 1 from public.activity_versions a where a.topic_id=t.id),
      'can_delete',private.catalog_topic_deletable(t.id)
    ) order by t.position,t.slug)
      from public.topics t left join lateral (
        select * from public.topic_versions x where x.topic_id=t.id
        order by (x.status='draft') desc,(x.id=t.live_metadata_version_id) desc nulls last,x.version_no desc limit 1
      ) v on true),'[]')
  ) into result;
  return result;
end $$;

create function private.admin_manage_catalog(p_kind text,p_action text,p_id uuid,p_parent_id uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
<<catalog>>
declare
  entry_id uuid:=coalesce(p_id,gen_random_uuid()); entry_status public.content_status;
  parent_id uuid; parent_status public.content_status; title text; slug text; description text;
  position integer; draft_id uuid; base public.topic_versions%rowtype; version_number integer;
  objectives jsonb; duration integer; prerequisites jsonb; video text;
begin
  if not coalesce(public.is_admin(),false) then raise exception 'Faculty access required' using errcode='42501'; end if;
  if p_kind not in ('course','module','topic') or p_kind is null or p_action not in ('save','publish','archive','restore','delete') or p_action is null then
    raise exception 'Invalid catalog action';
  end if;
  if p_action<>'save' and p_id is null then raise exception 'Entry ID required'; end if;
  if p_id is not null then
    if p_kind='course' then select status into entry_status from public.courses where id=p_id for update;
    elsif p_kind='module' then select status,course_id into entry_status,parent_id from public.modules where id=p_id for update;
    else select status,module_id into entry_status,parent_id from public.topics where id=p_id for update; end if;
    if not found then raise exception 'Catalog entry not found'; end if;
  end if;
  if p_action='save' then
    if entry_status='archived' then raise exception 'Restore the entry before editing'; end if;
    title:=nullif(btrim(p_data->>'title'),''); slug:=lower(nullif(btrim(p_data->>'slug'),''));
    position:=coalesce((p_data->>'position')::integer,0);
    if title is null or char_length(title)>200 or slug is null or slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      or char_length(slug)>100 or position<0 then raise exception 'Provide a title, valid URL slug and nonnegative position'; end if;
    -- Slugs remain stable after creation so existing links keep working.
    if p_id is not null then
      if p_kind='course' then select c.slug into slug from public.courses c where c.id=p_id;
      elsif p_kind='module' then select m.slug into slug from public.modules m where m.id=p_id;
      else select t.slug into slug from public.topics t where t.id=p_id; end if;
    end if;
    if p_kind='course' then
      description:=coalesce(p_data->>'description','');
      if p_id is null then insert into public.courses(id,slug,title,description,position,status) values(entry_id,slug,title,description,position,'draft');
      else update public.courses c set title=catalog.title,description=catalog.description,position=catalog.position where c.id=entry_id; end if;
    elsif p_kind='module' then
      parent_id:=coalesce(p_parent_id,parent_id);
      select status into parent_status from public.courses where id=parent_id for share;
      if not found or parent_status='archived' then raise exception 'An active parent course is required'; end if;
      if p_id is not null and parent_id is distinct from (select course_id from public.modules where id=p_id) then raise exception 'Module parent cannot be changed'; end if;
      if p_id is null then insert into public.modules(id,course_id,slug,title,position,status) values(entry_id,parent_id,slug,title,position,'draft');
      else update public.modules m set title=catalog.title,position=catalog.position where m.id=entry_id; end if;
    else
      parent_id:=coalesce(p_parent_id,parent_id);
      select status into parent_status from public.modules where id=parent_id for share;
      if not found or parent_status='archived' then raise exception 'An active parent module is required'; end if;
      if p_id is not null and parent_id is distinct from (select module_id from public.topics where id=p_id) then raise exception 'Topic parent cannot be changed'; end if;
      if p_id is null then insert into public.topics(id,module_id,slug,position,status) values(entry_id,parent_id,slug,position,'draft');
      else update public.topics t set position=catalog.position where t.id=entry_id; end if;
      if jsonb_typeof(p_data->'objectives') is distinct from 'array' or jsonb_typeof(coalesce(p_data->'prerequisites','[]'))<>'array' then
        raise exception 'Objectives and prerequisites must be arrays';
      end if;
      objectives:=p_data->'objectives'; prerequisites:=coalesce(p_data->'prerequisites','[]');
      duration:=coalesce((p_data->>'duration_seconds')::integer,0); video:=nullif(btrim(p_data->>'video_url'),'');
      if duration<0 or (video is not null and not private.valid_web_url(video)) then raise exception 'Invalid duration or video URL'; end if;
      select * into base from public.topic_versions where topic_id=entry_id and status='draft' order by version_no desc limit 1;
      if found then
        update public.topic_versions v set title=catalog.title,summary=coalesce(p_data->>'summary',''),
          objectives=catalog.objectives,prerequisites=catalog.prerequisites,
          duration_seconds=duration,video_url=video,default_language=coalesce(nullif(p_data->>'default_language',''),'Python 3.11') where v.id=base.id;
      else
        select coalesce(max(version_no),0)+1 into version_number from public.topic_versions where topic_id=entry_id;
        insert into public.topic_versions(topic_id,version_no,title,summary,objectives,prerequisites,duration_seconds,video_url,default_language,status)
          values(entry_id,version_number,title,coalesce(p_data->>'summary',''),objectives,prerequisites,duration,video,coalesce(nullif(p_data->>'default_language',''),'Python 3.11'),'draft');
      end if;
    end if;
  elsif p_action='delete' then
    if entry_status<>'draft' then raise exception 'Only unused drafts can be deleted. Archive published entries instead.'; end if;
    if p_kind='course' then
      if exists(select 1 from public.modules where course_id=entry_id) then raise exception 'Remove or archive the course modules first'; end if;
      delete from public.courses where id=entry_id;
    elsif p_kind='module' then
      if exists(select 1 from public.topics where module_id=entry_id) then raise exception 'This module contains topics. Archive it to preserve history.'; end if;
      delete from public.modules where id=entry_id;
    else
      if not private.catalog_topic_deletable(entry_id) then raise exception 'This topic has learner or publication history. Archive it instead.'; end if;
      delete from public.import_batches b using public.activity_versions v where b.draft_version_id=v.id and v.topic_id=entry_id;
      delete from public.code_test_cases x using public.code_challenges c,public.activity_versions v
        where x.challenge_id=c.id and c.activity_version_id=v.id and v.topic_id=entry_id;
      delete from public.code_challenges c using public.activity_versions v where c.activity_version_id=v.id and v.topic_id=entry_id;
      delete from public.mcq_questions q using public.activity_versions v where q.activity_version_id=v.id and v.topic_id=entry_id;
      delete from public.case_studies s using public.activity_versions v where s.activity_version_id=v.id and v.topic_id=entry_id;
      delete from public.activity_versions where topic_id=entry_id;
      delete from public.topic_versions where topic_id=entry_id;
      delete from public.topics where id=entry_id;
    end if;
  else
    if p_action='publish' and p_kind='topic' then raise exception 'Publish topics through Preview & publish'; end if;
    if p_action='publish' and entry_status<>'draft' then raise exception 'Only drafts can be published'; end if;
    if p_action='restore' and entry_status<>'archived' then raise exception 'Only archived entries can be restored'; end if;
    if p_action='archive' and entry_status='archived' then raise exception 'Already archived'; end if;
    if p_action='publish' and p_kind='module' and not exists(select 1 from public.courses where id=parent_id and status='published') then
      raise exception 'Publish the parent course first';
    end if;
    if p_action='restore' and p_kind='topic' and exists(select 1 from public.topics t join public.topic_versions v on v.id=t.live_metadata_version_id
      join public.modules m on m.id=t.module_id join public.courses c on c.id=m.course_id
      where t.id=entry_id and m.status='published' and c.status='published' and v.status='published') then
      update public.topics set status='published' where id=entry_id;
    elsif p_kind='course' then update public.courses set status=case p_action when 'archive' then 'archived'::public.content_status when 'publish' then 'published'::public.content_status else 'draft'::public.content_status end where id=entry_id;
    elsif p_kind='module' then update public.modules set status=case p_action when 'archive' then 'archived'::public.content_status when 'publish' then 'published'::public.content_status else 'draft'::public.content_status end where id=entry_id;
    else update public.topics set status=case when p_action='archive' then 'archived'::public.content_status else 'draft'::public.content_status end where id=entry_id; end if;
  end if;
  return jsonb_build_object('id',entry_id,'kind',p_kind,'action',p_action);
end $$;

create function public.admin_get_catalog_structure() returns jsonb language sql stable security invoker set search_path=public
  as $$ select private.admin_get_catalog_structure() $$;
create function public.admin_manage_catalog(p_kind text,p_action text,p_id uuid default null,p_parent_id uuid default null,p_data jsonb default '{}')
  returns jsonb language sql security invoker set search_path=public
  as $$ select private.admin_manage_catalog(p_kind,p_action,p_id,p_parent_id,p_data) $$;
revoke all on function private.admin_get_catalog_structure(),public.admin_get_catalog_structure(),
  private.admin_manage_catalog(text,text,uuid,uuid,jsonb),public.admin_manage_catalog(text,text,uuid,uuid,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function private.admin_get_catalog_structure(),public.admin_get_catalog_structure(),
  private.admin_manage_catalog(text,text,uuid,uuid,jsonb),public.admin_manage_catalog(text,text,uuid,uuid,jsonb) to authenticated;
-- Structural writes now go through the checked functions.
revoke insert,update,delete on public.courses,public.modules,public.topics,public.topic_versions from authenticated;
revoke insert (id,module_id,slug,position),update (module_id,slug,position) on public.topics from authenticated;
