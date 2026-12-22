-- RLS and privileges are both necessary: Supabase projects may have broad default grants.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to anon, authenticated;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin');
$$;
revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

-- These helpers inspect only publication state and avoid recursive RLS between the catalog tables.
create function private.is_public_topic(topic uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.topics t
    join public.modules m on m.id = t.module_id
    join public.courses c on c.id = m.course_id
    join public.topic_versions v on v.id = t.live_metadata_version_id and v.topic_id = t.id
    where t.id = topic and t.status = 'published' and m.status = 'published'
      and c.status = 'published' and v.status = 'published'
      and exists (select 1 from public.activity_versions a
        where a.topic_id = t.id and a.state = 'published')
  );
$$;
create function private.is_public_module(module uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.topics t
    where t.module_id = module and private.is_public_topic(t.id));
$$;
create function private.is_public_course(course uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.modules m
    where m.course_id = course and private.is_public_module(m.id));
$$;
create function private.is_live_metadata(version uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.topics t
    where t.live_metadata_version_id = version and private.is_public_topic(t.id));
$$;
create function private.is_public_activity(version uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.activity_versions a
    where a.id = version and a.state = 'published' and private.is_public_topic(a.topic_id));
$$;
create function private.is_public_challenge(challenge uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.code_challenges c
    where c.id = challenge and private.is_public_activity(c.activity_version_id));
$$;
create function private.is_public_case(study uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.case_studies c
    where c.id = study and private.is_public_activity(c.activity_version_id));
$$;
create function private.owns_attempt(attempt uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.quiz_attempts a
    where a.id = attempt and a.user_id = (select auth.uid()));
$$;
create function private.can_edit_answer(attempt uuid, question uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.quiz_attempts a join public.mcq_questions q
      on q.activity_version_id = a.activity_version_id
    where a.id = $1 and q.id = $2
      and a.user_id = (select auth.uid()) and a.status = 'in_progress'
  );
$$;
create function private.is_public_industry(version uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.activity_versions a
    where a.id = version and a.type = 'industry' and private.is_public_activity(a.id));
$$;

revoke all on function private.is_public_topic(uuid), private.is_public_module(uuid),
  private.is_public_course(uuid), private.is_live_metadata(uuid),
  private.is_public_activity(uuid), private.is_public_challenge(uuid),
  private.is_public_case(uuid), private.owns_attempt(uuid), private.can_edit_answer(uuid, uuid),
  private.is_public_industry(uuid) from public, anon, authenticated;
grant execute on function private.is_public_topic(uuid), private.is_public_module(uuid),
  private.is_public_course(uuid), private.is_live_metadata(uuid),
  private.is_public_activity(uuid), private.is_public_challenge(uuid),
  private.is_public_case(uuid) to anon, authenticated;
grant execute on function private.owns_attempt(uuid), private.can_edit_answer(uuid, uuid),
  private.is_public_industry(uuid) to authenticated;

-- Public counts for the topic hub. Anonymous users need neither question banks nor starter code
-- to browse the catalog. Only the current published release contributes to the counts.
create function public.catalog_activity_counts()
returns table (activity_version_id uuid, item_count bigint, case_minutes integer)
language sql stable security definer set search_path = '' as $$
  select a.id,
    case a.type
      when 'quiz' then (select count(*) from public.mcq_questions q where q.activity_version_id = a.id)
      when 'debug' then (select count(*) from public.code_challenges d where d.activity_version_id = a.id)
      else (select count(*) from public.case_studies s where s.activity_version_id = a.id)
    end,
    case when a.type = 'industry' then
      coalesce((select case
        when jsonb_typeof(s.structured_body -> 'read_minutes') = 'number'
          then greatest(1, least(120, (s.structured_body ->> 'read_minutes')::numeric))::integer
        else 6 end
        from public.case_studies s where s.activity_version_id = a.id), 0)
      else 0 end
  from public.activity_versions a where private.is_public_activity(a.id);
$$;
revoke all on function public.catalog_activity_counts() from public, anon, authenticated;
grant execute on function public.catalog_activity_counts() to anon, authenticated;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'courses', 'modules', 'topics', 'topic_versions', 'activity_versions',
    'mcq_questions', 'mcq_keys', 'quiz_attempts', 'quiz_answers', 'code_challenges',
    'code_references', 'code_test_cases', 'code_drafts', 'code_submissions', 'debug_events',
    'case_studies', 'case_sources', 'activity_progress', 'review_items', 'import_batches', 'publish_events'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant all on table public.%I to service_role', table_name);
  end loop;
end;
$$;

grant select on public.courses, public.modules, public.topics, public.topic_versions,
  public.activity_versions, public.case_studies, public.case_sources, public.code_test_cases
  to anon, authenticated;

create policy public_courses on public.courses for select to anon, authenticated
  using (private.is_public_course(id));
create policy public_modules on public.modules for select to anon, authenticated
  using (private.is_public_module(id));
create policy public_topics on public.topics for select to anon, authenticated
  using (private.is_public_topic(id));
create policy public_metadata on public.topic_versions for select to anon, authenticated
  using (private.is_live_metadata(id));
create policy public_activities on public.activity_versions for select to anon, authenticated
  using (private.is_public_activity(id));
create policy public_cases on public.case_studies for select to anon, authenticated
  using (private.is_public_activity(activity_version_id));
create policy public_sources on public.case_sources for select to anon, authenticated
  using (private.is_public_case(case_study_id));
create policy public_visible_tests on public.code_test_cases for select to anon, authenticated
  using (visibility = 'visible' and private.is_public_challenge(challenge_id));

-- Published prompts are available to authenticated learners. Answer keys and reference/hint
-- bodies have no grants or policies for either browser role, including an authenticated admin.
grant select on public.mcq_questions, public.code_challenges to authenticated;
create policy student_published_questions on public.mcq_questions for select to authenticated
  using (private.is_public_activity(activity_version_id));
create policy student_published_challenges on public.code_challenges for select to authenticated
  using (private.is_public_activity(activity_version_id));

-- Profiles are provisioned by the Auth trigger. Column grants keep role server managed.
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy own_profile_read on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy own_profile_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create function public.guard_profile_role() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.role is distinct from old.role and current_user in ('anon', 'authenticated') then
    raise exception 'Profile role is server managed' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_profile_role() from public, anon, authenticated;
create trigger guard_profile_role before update of role on public.profiles
  for each row execute function public.guard_profile_role();

-- The student can save working answers, but scores, correctness, submission states and
-- sandbox results belong to future server-side grading endpoints.
grant select on public.quiz_attempts, public.quiz_answers to authenticated;
grant insert (user_id, activity_version_id, mode, question_order) on public.quiz_attempts to authenticated;
grant update (question_order) on public.quiz_attempts to authenticated;
create policy own_attempt_read on public.quiz_attempts for select to authenticated
  using (user_id = (select auth.uid()));
create policy own_attempt_create on public.quiz_attempts for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'in_progress'
    and private.is_public_activity(activity_version_id));
create policy own_attempt_update on public.quiz_attempts for update to authenticated
  using (user_id = (select auth.uid()) and status = 'in_progress')
  with check (user_id = (select auth.uid()) and status = 'in_progress');

grant insert (attempt_id, question_id, selected_option, confidence, flagged) on public.quiz_answers to authenticated;
grant update (selected_option, confidence, flagged) on public.quiz_answers to authenticated;
create policy own_answer_read on public.quiz_answers for select to authenticated
  using (private.owns_attempt(attempt_id));
create policy own_answer_create on public.quiz_answers for insert to authenticated
  with check (private.can_edit_answer(attempt_id, question_id));
create policy own_answer_update on public.quiz_answers for update to authenticated
  using (private.can_edit_answer(attempt_id, question_id))
  with check (private.can_edit_answer(attempt_id, question_id));

grant select, delete on public.code_drafts to authenticated;
grant insert (user_id, challenge_id, code), update (code) on public.code_drafts to authenticated;
create policy own_code_draft_read on public.code_drafts for select to authenticated
  using (user_id = (select auth.uid()));
create policy own_code_draft_create on public.code_drafts for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_public_challenge(challenge_id));
create policy own_code_draft_update on public.code_drafts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_code_draft_delete on public.code_drafts for delete to authenticated
  using (user_id = (select auth.uid()));

grant select on public.code_submissions to authenticated;
grant insert (user_id, challenge_id, request_id, code, run_kind) on public.code_submissions to authenticated;
create policy own_submission_read on public.code_submissions for select to authenticated
  using (user_id = (select auth.uid()));
create policy own_submission_create on public.code_submissions for insert to authenticated
  with check (user_id = (select auth.uid()) and state = 'queued' and private.is_public_challenge(challenge_id));

grant select on public.debug_events to authenticated;
grant insert (user_id, challenge_id, event_type, event_value) on public.debug_events to authenticated;
create policy own_event_read on public.debug_events for select to authenticated
  using (user_id = (select auth.uid()));
create policy own_event_create on public.debug_events for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_public_challenge(challenge_id)
    and event_type in ('hint_requested', 'reference_requested', 'reset', 'opened'));

-- Only industry read/completion is client managed. Quiz/debug completion is graded by the server.
grant select on public.activity_progress to authenticated;
grant insert (user_id, topic_id, activity_version_id, state, completed_at),
  update (state, completed_at) on public.activity_progress to authenticated;
create policy own_progress_read on public.activity_progress for select to authenticated
  using (user_id = (select auth.uid()));
create policy own_industry_progress_create on public.activity_progress for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_public_industry(activity_version_id));
create policy own_industry_progress_update on public.activity_progress for update to authenticated
  using (user_id = (select auth.uid()) and private.is_public_industry(activity_version_id))
  with check (user_id = (select auth.uid()) and private.is_public_industry(activity_version_id));

grant select on public.review_items to authenticated;
grant update (state, due_at) on public.review_items to authenticated;
create policy own_review_read on public.review_items for select to authenticated
  using (user_id = (select auth.uid()));
create policy own_review_update on public.review_items for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Admins can manage ordinary content and import drafts with server-assigned roles.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'courses', 'modules', 'topics', 'topic_versions', 'activity_versions',
    'mcq_questions', 'code_challenges', 'case_studies', 'case_sources'
  ] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    execute format('create policy admin_content on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', table_name);
  end loop;
end;
$$;

-- Hidden tests stay inaccessible even to faculty browsers. A trusted server manages them.
grant select, insert, update, delete on public.code_test_cases to authenticated;
create policy admin_visible_tests on public.code_test_cases for all to authenticated
  using ((select public.is_admin()) and visibility = 'visible')
  with check ((select public.is_admin()) and visibility = 'visible');

grant select, insert, update, delete on public.import_batches to authenticated;
create policy admin_import_read on public.import_batches for select to authenticated
  using ((select public.is_admin()));
create policy admin_import_create on public.import_batches for insert to authenticated
  with check ((select public.is_admin()) and admin_id = (select auth.uid()));
create policy admin_import_update on public.import_batches for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()) and admin_id = (select auth.uid()));
create policy admin_import_delete on public.import_batches for delete to authenticated
  using ((select public.is_admin()));

grant select, insert on public.publish_events to authenticated;
create policy admin_publish_read on public.publish_events for select to authenticated
  using ((select public.is_admin()));
create policy admin_publish_insert on public.publish_events for insert to authenticated
  with check ((select public.is_admin()) and admin_id = (select auth.uid()));
