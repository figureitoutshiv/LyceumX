-- Phase 1: Learning Progress Tracking (Course -> Module -> Topic mastery schema).
-- Additive only: preserves existing public.activity_type enum, triggers, and RPCs.
begin;

create type public.mastery_activity_type as enum ('quiz', 'debug', 'industry', 'interview');
create type public.mastery_level as enum ('0', '1', 'X');
create type public.progress_zone as enum ('red', 'yellow', 'green');

-- Configurable weights, thresholds, strategies, and fallback criteria (no hardcoded rules).
create table public.progress_config (
  key text primary key check (
    key in (
      'activity_weights',
      'zone_thresholds',
      'course_zone_strategy',
      'default_criteria',
      'topic_card_options'
    )
  ),
  value jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.progress_config (key, value)
values
  ('activity_weights', '{"quiz": 0.20, "debug": 0.30, "industry": 0.20, "interview": 0.30}'::jsonb),
  ('zone_thresholds', '{"red_max_exclusive": 40, "yellow_max_exclusive": 80}'::jsonb),
  ('course_zone_strategy', '"average"'::jsonb),
  ('default_criteria', '{
    "quiz": {
      "0": { "min_required": 20, "total_available": 40 },
      "1": { "min_required": 20, "total_available": 35 },
      "X": { "min_required": 10, "total_available": 25 }
    },
    "debug": {
      "0": { "min_required": null, "total_available": null },
      "1": { "min_required": null, "total_available": null },
      "X": { "min_required": null, "total_available": null }
    },
    "industry": {
      "0": { "min_required": 3, "total_available": 5 },
      "1": { "min_required": 1, "total_available": 3 },
      "X": { "min_required": 1, "total_available": 1 }
    },
    "interview": {
      "0": { "min_required": 12, "total_available": 18 },
      "1": { "min_required": 10, "total_available": 15 },
      "X": { "min_required": 5, "total_available": 10 }
    }
  }'::jsonb),
  ('topic_card_options', '{"show_level_bars_for_case_study": false, "show_level_bars_for_interview": false}'::jsonb)
on conflict (key) do nothing;

-- Per-topic minimum required & total available pool per activity type and level.
-- Nullable min_required/total_available represent [OPEN] criteria awaiting confirmation.
create table public.topic_activity_criteria (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics(id) on delete cascade,
  activity_type public.mastery_activity_type not null,
  level public.mastery_level not null,
  min_required integer check (min_required is null or min_required >= 0),
  total_available integer check (total_available is null or total_available >= 0),
  updated_at timestamptz not null default now(),
  unique (topic_id, activity_type, level),
  check (min_required is null or total_available is null or total_available >= min_required)
);

-- Per-student, per-topic, per-activity, per-level summary progress counters.
create table public.student_activity_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  activity_type public.mastery_activity_type not null,
  level public.mastery_level not null,
  completed_count integer not null default 0 check (completed_count >= 0),
  correct_count integer not null default 0 check (correct_count >= 0),
  source text not null default 'manual' check (source in ('manual', 'quiz_sync', 'debug_sync', 'industry_sync')),
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id, activity_type, level),
  check (correct_count <= completed_count)
);

-- Per-student completion tick-boxes for manual activities (Case Study / Interview Questions).
create table public.student_checklist_items (
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid not null references public.topics(id) on delete cascade,
  activity_type public.mastery_activity_type not null,
  level public.mastery_level not null,
  item_key text not null check (btrim(item_key) <> '' and char_length(item_key) <= 100),
  completed boolean not null default false,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id, activity_type, level, item_key),
  check ((completed = true) = (completed_at is not null))
);

create index topic_activity_criteria_topic_idx on public.topic_activity_criteria(topic_id);
create index student_activity_progress_user_topic_idx on public.student_activity_progress(user_id, topic_id);
create index student_checklist_items_user_topic_idx on public.student_checklist_items(user_id, topic_id, activity_type, level);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'progress_config',
    'topic_activity_criteria',
    'student_activity_progress',
    'student_checklist_items'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      table_name
    );
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant all on table public.%I to service_role', table_name);
  end loop;
end;
$$;

-- Config and published criteria are readable; admin manages writes.
grant select on public.progress_config, public.topic_activity_criteria to anon, authenticated;
grant insert, update, delete on public.progress_config, public.topic_activity_criteria to authenticated;

create policy read_progress_config on public.progress_config
  for select to anon, authenticated using (true);
create policy admin_manage_progress_config on public.progress_config
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy public_topic_criteria on public.topic_activity_criteria
  for select to anon, authenticated using (private.is_public_topic(topic_id));
create policy admin_manage_criteria on public.topic_activity_criteria
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

-- Student progress and checklist tables are read-only for authenticated users.
-- All student mutations go through validated server RPCs introduced in Phase 2.
grant select on public.student_activity_progress, public.student_checklist_items to authenticated;

create policy own_mastery_progress_read on public.student_activity_progress
  for select to authenticated using (user_id = (select auth.uid()));
create policy admin_mastery_progress_read on public.student_activity_progress
  for select to authenticated using ((select public.is_admin()));

create policy own_checklist_items_read on public.student_checklist_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy admin_checklist_items_read on public.student_checklist_items
  for select to authenticated using ((select public.is_admin()));

-- Ensure unenrollment deletes mastery progress & checklist data when requested.
create or replace function public.unenroll_from_course(p_course_slug text, p_delete_data boolean default true)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  learner uuid := auth.uid();
  course uuid;
begin
  if learner is null or not exists(select 1 from public.profiles where id = learner and role = 'student') then
    raise exception 'Student account required' using errcode = '42501';
  end if;
  select c.id into course from public.courses c where c.slug = p_course_slug and c.status = 'published';
  if course is null then raise exception 'Published course unavailable'; end if;

  if p_delete_data then
    delete from public.student_checklist_items sci
    where sci.user_id = learner and sci.topic_id in (
      select t.id from public.topics t join public.modules m on m.id = t.module_id where m.course_id = course);
    delete from public.student_activity_progress sap
    where sap.user_id = learner and sap.topic_id in (
      select t.id from public.topics t join public.modules m on m.id = t.module_id where m.course_id = course);
    delete from public.review_items r where r.user_id = learner and r.source_version_id in (
      select av.id from public.activity_versions av join public.topics t on t.id = av.topic_id
      join public.modules m on m.id = t.module_id where m.course_id = course);
    delete from public.quiz_attempts a where a.user_id = learner and a.activity_version_id in (
      select av.id from public.activity_versions av join public.topics t on t.id = av.topic_id
      join public.modules m on m.id = t.module_id where m.course_id = course);
    delete from public.code_drafts d where d.user_id = learner and d.challenge_id in (
      select ch.id from public.code_challenges ch join public.activity_versions av on av.id = ch.activity_version_id
      join public.topics t on t.id = av.topic_id join public.modules m on m.id = t.module_id where m.course_id = course);
    delete from public.code_submissions s where s.user_id = learner and s.challenge_id in (
      select ch.id from public.code_challenges ch join public.activity_versions av on av.id = ch.activity_version_id
      join public.topics t on t.id = av.topic_id join public.modules m on m.id = t.module_id where m.course_id = course);
    delete from public.debug_events e where e.user_id = learner and e.challenge_id in (
      select ch.id from public.code_challenges ch join public.activity_versions av on av.id = ch.activity_version_id
      join public.topics t on t.id = av.topic_id join public.modules m on m.id = t.module_id where m.course_id = course);
    delete from public.activity_progress p where p.user_id = learner and p.topic_id in (
      select t.id from public.topics t join public.modules m on m.id = t.module_id where m.course_id = course);
  end if;
  delete from public.course_enrollments where user_id = learner and course_id = course;
  return jsonb_build_object('enrolled', false, 'course_slug', p_course_slug, 'student_data_deleted', p_delete_data);
end $$;

revoke all on function public.unenroll_from_course(text, boolean) from public, anon, service_role;
grant execute on function public.unenroll_from_course(text, boolean) to authenticated;

commit;
notify pgrst, 'reload schema';
