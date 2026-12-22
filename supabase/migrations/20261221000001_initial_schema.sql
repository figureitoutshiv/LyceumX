-- LyceumX V1. Content releases and their private grading data have separate lifecycles.
create type public.user_role as enum ('student', 'admin');
create type public.content_status as enum ('draft', 'published', 'archived');
create type public.activity_type as enum ('quiz', 'debug', 'industry');
create type public.activity_state as enum ('draft', 'ready', 'published', 'archived');
create type public.quiz_mode as enum ('practice', 'test');
create type public.attempt_status as enum ('in_progress', 'submitted', 'abandoned');
create type public.test_visibility as enum ('visible', 'hidden');
create type public.evidence_type as enum ('documented', 'illustrative');
create type public.run_kind as enum ('run', 'submit');
create type public.submission_state as enum ('queued', 'running', 'completed', 'failed');
create type public.progress_state as enum ('not_started', 'in_progress', 'completed');
create type public.review_source as enum ('quiz', 'debug');
create type public.review_state as enum ('due', 'snoozed', 'reviewed', 'dismissed');
create type public.import_kind as enum ('quiz', 'debug', 'industry');
create type public.import_status as enum ('staged', 'validated', 'committed', 'failed');
create type public.publish_action as enum ('publish', 'unpublish', 'archive');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 100),
  role public.user_role not null default 'student',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (btrim(title) <> ''),
  description text not null default '',
  position integer not null default 0 check (position >= 0),
  status public.content_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (btrim(title) <> ''),
  position integer not null default 0 check (position >= 0),
  status public.content_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, slug)
);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  position integer not null default 0 check (position >= 0),
  status public.content_status not null default 'draft',
  live_metadata_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (module_id, slug)
);

create table public.topic_versions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics(id),
  version_no integer not null check (version_no > 0),
  title text not null check (btrim(title) <> ''),
  summary text not null default '',
  objectives jsonb not null default '[]'::jsonb check (jsonb_typeof(objectives) = 'array'),
  video_url text,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  prerequisites jsonb not null default '[]'::jsonb check (jsonb_typeof(prerequisites) = 'array'),
  default_language text not null default 'Python 3.11',
  status public.content_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, version_no),
  unique (topic_id, id)
);

alter table public.topics add constraint topics_live_metadata_fk
  foreign key (id, live_metadata_version_id) references public.topic_versions(topic_id, id);

create table public.activity_versions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.topics(id),
  type public.activity_type not null,
  version_no integer not null check (version_no > 0),
  state public.activity_state not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, type, version_no),
  unique (topic_id, id),
  check (state <> 'published' or published_at is not null)
);
-- A topic may release each activity independently, with one current version per activity.
create unique index activity_versions_one_live_type on public.activity_versions(topic_id, type)
  where state = 'published';

create table public.mcq_questions (
  id uuid primary key default gen_random_uuid(),
  activity_version_id uuid not null references public.activity_versions(id),
  external_id text not null check (btrim(external_id) <> ''),
  question text not null check (btrim(question) <> ''),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) >= 2),
  concept_tag text not null,
  difficulty text not null check (difficulty in ('Easy', 'Intermediate', 'Advanced')),
  question_type text not null check (question_type in ('single_choice', 'multiple_select')),
  code_snippet text,
  timestamp_seconds integer check (timestamp_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (activity_version_id, external_id),
  unique (activity_version_id, id)
);

create table public.mcq_keys (
  question_id uuid primary key references public.mcq_questions(id) on delete cascade,
  correct_option jsonb not null check (jsonb_typeof(correct_option) in ('number', 'array')),
  explanation text not null,
  misconception text,
  updated_at timestamptz not null default now()
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_version_id uuid not null references public.activity_versions(id),
  mode public.quiz_mode not null,
  status public.attempt_status not null default 'in_progress',
  question_order jsonb not null default '[]'::jsonb check (jsonb_typeof(question_order) = 'array'),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  score numeric check (score >= 0),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (status <> 'submitted' or submitted_at is not null)
);

create table public.quiz_answers (
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.mcq_questions(id),
  selected_option jsonb check (jsonb_typeof(selected_option) in ('number', 'array')),
  confidence text check (confidence in ('low', 'medium', 'high')),
  flagged boolean not null default false,
  correct boolean,
  committed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

create table public.code_challenges (
  id uuid primary key default gen_random_uuid(),
  activity_version_id uuid not null references public.activity_versions(id),
  external_id text not null check (btrim(external_id) <> ''),
  title text not null check (btrim(title) <> ''),
  description text not null,
  starter_code text not null,
  language text not null default 'python',
  dependency_profile text not null default 'stdlib',
  entrypoint text not null,
  difficulty text not null check (difficulty in ('Easy', 'Intermediate', 'Advanced')),
  bug_type text not null,
  concept_tag text not null,
  hints_meta jsonb not null default '[]'::jsonb check (jsonb_typeof(hints_meta) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (activity_version_id, external_id),
  unique (activity_version_id, id)
);

create table public.code_references (
  challenge_id uuid primary key references public.code_challenges(id) on delete cascade,
  correct_code text not null,
  explanation text not null,
  hints jsonb not null default '[]'::jsonb check (jsonb_typeof(hints) = 'array'),
  updated_at timestamptz not null default now()
);

create table public.code_test_cases (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.code_challenges(id),
  external_id text not null check (btrim(external_id) <> ''),
  args jsonb not null,
  expected jsonb not null,
  visibility public.test_visibility not null default 'hidden',
  atol numeric check (atol >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (challenge_id, external_id)
);

create table public.code_drafts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  challenge_id uuid not null references public.code_challenges(id),
  code text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, challenge_id)
);

create table public.code_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  challenge_id uuid not null references public.code_challenges(id),
  request_id uuid not null unique,
  code text not null,
  run_kind public.run_kind not null,
  state public.submission_state not null default 'queued',
  result_summary jsonb,
  outcome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.debug_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  challenge_id uuid not null references public.code_challenges(id),
  event_type text not null check (btrim(event_type) <> ''),
  event_value jsonb,
  created_at timestamptz not null default now()
);

create table public.case_studies (
  id uuid primary key default gen_random_uuid(),
  activity_version_id uuid not null unique references public.activity_versions(id),
  title text not null check (btrim(title) <> ''),
  sector text not null,
  evidence_type public.evidence_type not null default 'illustrative',
  structured_body jsonb not null check (jsonb_typeof(structured_body) = 'object'),
  cover_path text,
  alt_text text not null default '',
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.case_sources (
  id uuid primary key default gen_random_uuid(),
  case_study_id uuid not null references public.case_studies(id) on delete cascade,
  title text not null,
  url text not null check (url ~ '^https?://'),
  published_at timestamptz,
  accessed_at timestamptz not null default now(),
  position integer not null default 0 check (position >= 0),
  updated_at timestamptz not null default now(),
  unique (case_study_id, url)
);

create table public.activity_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  topic_id uuid not null references public.topics(id),
  activity_version_id uuid not null,
  state public.progress_state not null default 'not_started',
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, activity_version_id),
  foreign key (topic_id, activity_version_id) references public.activity_versions(topic_id, id),
  check ((state = 'completed') = (completed_at is not null))
);

create table public.review_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_type public.review_source not null,
  source_version_id uuid not null references public.activity_versions(id),
  question_id uuid references public.mcq_questions(id),
  challenge_id uuid references public.code_challenges(id),
  due_at timestamptz not null default now(),
  reason text not null,
  state public.review_state not null default 'due',
  last_attempt_id uuid references public.quiz_attempts(id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (source_version_id, question_id) references public.mcq_questions(activity_version_id, id),
  foreign key (source_version_id, challenge_id) references public.code_challenges(activity_version_id, id),
  check (num_nonnulls(question_id, challenge_id) = 1),
  check ((source_type = 'quiz' and question_id is not null) or (source_type = 'debug' and challenge_id is not null)),
  check (source_type = 'quiz' or last_attempt_id is null)
);
create unique index review_items_question_unique on public.review_items(user_id, source_version_id, question_id) where question_id is not null;
create unique index review_items_challenge_unique on public.review_items(user_id, source_version_id, challenge_id) where challenge_id is not null;

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  draft_version_id uuid not null references public.activity_versions(id),
  kind public.import_kind not null,
  checksum text not null,
  status public.import_status not null default 'staged',
  error_report jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.publish_events (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  topic_id uuid not null references public.topics(id),
  versions jsonb not null check (jsonb_typeof(versions) in ('object', 'array')),
  action public.publish_action not null,
  created_at timestamptz not null default now()
);

create index modules_course_position_idx on public.modules(course_id, position);
create index topics_module_position_idx on public.topics(module_id, position);
create index topic_versions_topic_status_idx on public.topic_versions(topic_id, status);
create index activity_versions_topic_state_idx on public.activity_versions(topic_id, state);
create index quiz_attempts_user_started_idx on public.quiz_attempts(user_id, started_at desc);
create index quiz_attempts_version_idx on public.quiz_attempts(activity_version_id);
create index quiz_answers_question_idx on public.quiz_answers(question_id);
create index code_drafts_challenge_idx on public.code_drafts(challenge_id);
create index code_submissions_user_created_idx on public.code_submissions(user_id, created_at desc);
create index code_submissions_challenge_idx on public.code_submissions(challenge_id);
create index debug_events_user_challenge_idx on public.debug_events(user_id, challenge_id, created_at);
create index case_sources_case_position_idx on public.case_sources(case_study_id, position);
create index activity_progress_user_topic_idx on public.activity_progress(user_id, topic_id);
create index review_items_user_due_idx on public.review_items(user_id, state, due_at);
create index import_batches_draft_idx on public.import_batches(draft_version_id, created_at);
create index publish_events_topic_idx on public.publish_events(topic_id, created_at);

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'courses', 'modules', 'topics', 'topic_versions', 'activity_versions',
    'mcq_questions', 'mcq_keys', 'quiz_attempts', 'quiz_answers', 'code_challenges',
    'code_references', 'code_test_cases', 'code_drafts', 'code_submissions',
    'case_studies', 'case_sources', 'activity_progress', 'review_items', 'import_batches'
  ] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', table_name);
  end loop;
end;
$$;

create function public.create_user_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, role)
  values (new.id,
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(new.email, '@', 1), ''), 'Learner'), 100),
    'student')
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.create_user_profile() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.create_user_profile();

-- An existing project may already contain Auth users when the foundation is applied.
insert into public.profiles (id, display_name, role)
select id, left(coalesce(nullif(btrim(raw_user_meta_data ->> 'display_name'), ''),
  nullif(split_part(email, '@', 1), ''), 'Learner'), 100), 'student'
from auth.users on conflict (id) do nothing;

-- Validate content type independently of who is writing, including future service APIs.
create function public.check_activity_kind() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from public.activity_versions
    where id = new.activity_version_id and type = tg_argv[0]::public.activity_type
  ) then
    raise exception 'Activity version must have type %', tg_argv[0] using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger mcq_question_kind before insert or update of activity_version_id on public.mcq_questions
  for each row execute function public.check_activity_kind('quiz');
create trigger quiz_attempt_kind before insert or update of activity_version_id on public.quiz_attempts
  for each row execute function public.check_activity_kind('quiz');
create trigger code_challenge_kind before insert or update of activity_version_id on public.code_challenges
  for each row execute function public.check_activity_kind('debug');
create trigger case_study_kind before insert or update of activity_version_id on public.case_studies
  for each row execute function public.check_activity_kind('industry');

create function public.guard_activity_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.topic_id is distinct from old.topic_id or new.type is distinct from old.type
    or new.version_no is distinct from old.version_no then
    raise exception 'Activity version identity is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_activity_identity before update of topic_id, type, version_no on public.activity_versions
  for each row execute function public.guard_activity_identity();

create function public.check_quiz_answer_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from public.quiz_attempts a join public.mcq_questions q
      on q.activity_version_id = a.activity_version_id
    where a.id = new.attempt_id and q.id = new.question_id
  ) then
    raise exception 'Answer question must belong to the attempt release' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger check_quiz_answer_version before insert or update of attempt_id, question_id on public.quiz_answers
  for each row execute function public.check_quiz_answer_version();

create function public.check_review_attempt() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.last_attempt_id is not null and not exists (
    select 1 from public.quiz_attempts a
    where a.id = new.last_attempt_id and a.user_id = new.user_id and a.activity_version_id = new.source_version_id
  ) then
    raise exception 'Review attempt must belong to the same learner and release' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger check_review_attempt before insert or update of last_attempt_id, user_id, source_version_id on public.review_items
  for each row execute function public.check_review_attempt();

revoke all on function public.set_updated_at(), public.check_activity_kind(), public.guard_activity_identity(),
  public.check_quiz_answer_version(), public.check_review_attempt() from public, anon, authenticated;
