-- Step 03: versioned lesson content on topic metadata.
-- Lessons live on topic_versions, so existing publication and RLS rules already
-- limit public reads to the live metadata version and protect drafts.
begin;

alter table public.topic_versions add column lesson jsonb not null default '{}'::jsonb
  check (jsonb_typeof(lesson)='object');

-- An empty object means "no written lesson yet". Any other shape must be complete
-- enough to render: problem, explanation, worked example and a quick check.
create function private.valid_lesson(p_lesson jsonb) returns boolean
language sql immutable set search_path='' as $$
  select p_lesson is not null and jsonb_typeof(p_lesson)='object' and (
    p_lesson='{}'::jsonb or (
      jsonb_typeof(p_lesson->'problem')='string' and btrim(p_lesson->>'problem')<>'' and
      jsonb_typeof(p_lesson->'explanation')='string' and btrim(p_lesson->>'explanation')<>'' and
      jsonb_typeof(p_lesson->'example')='object' and
        btrim(coalesce(p_lesson->'example'->>'title',''))<>'' and
        btrim(coalesce(p_lesson->'example'->>'body',''))<>'' and
      jsonb_typeof(p_lesson->'quick_check')='object' and
        btrim(coalesce(p_lesson->'quick_check'->>'question',''))<>'' and
        jsonb_typeof(p_lesson->'quick_check'->'options')='array' and
        jsonb_array_length(p_lesson->'quick_check'->'options') between 2 and 6 and
        not exists(select 1 from jsonb_array_elements(p_lesson->'quick_check'->'options') o
          where jsonb_typeof(o)<>'string' or btrim(o#>>'{}')='') and
        jsonb_typeof(p_lesson->'quick_check'->'correct')='number' and
        (p_lesson->'quick_check'->>'correct') ~ '^[0-9]+$' and
        (p_lesson->'quick_check'->>'correct')::int < jsonb_array_length(p_lesson->'quick_check'->'options') and
        btrim(coalesce(p_lesson->'quick_check'->>'explanation',''))<>''
    )
  );
$$;

-- Lesson edits join the topic's draft metadata version, creating one from the
-- live release when no draft exists. Publication still happens only through
-- admin_publish_topic_atomic.
create function private.admin_save_lesson(p_topic_id uuid,p_lesson jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare topic public.topics%rowtype; draft public.topic_versions%rowtype; version_number integer;
begin
  if not public.is_admin() then raise exception 'Faculty access required' using errcode='42501'; end if;
  if not private.valid_lesson(p_lesson) then
    raise exception 'Lesson needs a problem, explanation, worked example and a quick check with a valid answer';
  end if;
  select * into topic from public.topics where id=p_topic_id for update;
  if not found then raise exception 'Topic not found'; end if;
  if topic.status='archived' then raise exception 'Restore the topic before editing'; end if;
  select * into draft from public.topic_versions where topic_id=topic.id and status='draft' order by version_no desc limit 1;
  if not found then
    select coalesce(max(version_no),0)+1 into version_number from public.topic_versions where topic_id=topic.id;
    insert into public.topic_versions(topic_id,version_no,title,summary,objectives,video_url,duration_seconds,prerequisites,default_language,status,lesson)
      select topic.id,version_number,v.title,v.summary,v.objectives,v.video_url,v.duration_seconds,v.prerequisites,v.default_language,'draft',p_lesson
      from public.topic_versions v where v.topic_id=topic.id and v.id=topic.live_metadata_version_id;
    if not found then raise exception 'Publish topic metadata before adding a lesson'; end if;
  else
    update public.topic_versions set lesson=p_lesson,updated_at=now() where id=draft.id;
  end if;
  return jsonb_build_object('topic_id',topic.id,'lesson',p_lesson);
end $$;

create function public.admin_save_lesson(p_topic_id uuid,p_lesson jsonb) returns jsonb
language sql security invoker set search_path=public as $$ select private.admin_save_lesson(p_topic_id,p_lesson) $$;

do $$ declare signature text; ns text; begin
  foreach signature in array array['admin_save_lesson(uuid,jsonb)'] loop
    foreach ns in array array['public','private'] loop
      execute format('revoke all on function %I.%s from public,anon,authenticated,service_role',ns,signature);
      execute format('grant execute on function %I.%s to authenticated',ns,signature);
    end loop;
  end loop;
end $$;
revoke all on function private.valid_lesson(jsonb) from public,anon,authenticated,service_role;

commit;
notify pgrst,'reload schema';
