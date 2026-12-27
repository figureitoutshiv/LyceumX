begin;
create or replace function private.live_debug_challenge(p_challenge uuid) returns public.code_challenges
language plpgsql stable security definer set search_path=public as $$
declare challenge public.code_challenges%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
  select c.* into challenge from public.code_challenges c join public.activity_versions v on v.id=c.activity_version_id
    join public.topics t on t.id=v.topic_id join public.modules m on m.id=t.module_id
    join public.course_enrollments e on e.course_id=m.course_id and e.user_id=auth.uid()
    where c.id=p_challenge and private.is_public_challenge(c.id);
  if not found then raise exception 'Enroll in this course to access its challenges' using errcode='42501'; end if;
  return challenge;
end $$;
create or replace function public.get_debug_challenges(p_topic_id uuid) returns jsonb
language plpgsql security invoker set search_path=public as $$
begin
  if not exists(select 1 from public.topics t join public.modules m on m.id=t.module_id
    join public.course_enrollments e on e.course_id=m.course_id and e.user_id=auth.uid() where t.id=p_topic_id) then
    raise exception 'Enroll in this course to access its challenges' using errcode='42501';
  end if;
  return private.get_debug_challenges(p_topic_id);
end $$;
create table public.course_enrollments (
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  primary key(user_id,course_id)
);
alter table public.course_enrollments enable row level security;
revoke all on public.course_enrollments from public,anon,authenticated,service_role;

create or replace function private.step9_topics()
returns table(topic_id uuid,topic_slug text,title text,course_id uuid,course_slug text,
  course_title text,published_at timestamptz,quiz_count bigint,debug_count bigint,industry_count bigint)
language sql stable security definer set search_path=public as $$
  select t.id,t.slug,tv.title,c.id,c.slug,c.title,max(v.published_at),
    count(v.id) filter(where v.type='quiz'),count(v.id) filter(where v.type='debug'),
    count(v.id) filter(where v.type='industry')
  from public.topics t join public.topic_versions tv on tv.id=t.live_metadata_version_id
    join public.modules m on m.id=t.module_id join public.courses c on c.id=m.course_id
    join public.activity_versions v on v.topic_id=t.id and v.state='published'
    join public.course_enrollments e on e.course_id=c.id and e.user_id=auth.uid()
  where t.status='published' and tv.status='published' and m.status='published' and c.status='published'
  group by t.id,t.slug,tv.title,c.id,c.slug,c.title;
$$;

create function public.get_my_enrollments() returns table(course_slug text,enrolled_at timestamptz)
language sql stable security definer set search_path=public as $$
  select c.slug,e.enrolled_at from public.course_enrollments e
  join public.courses c on c.id=e.course_id join public.profiles p on p.id=e.user_id
  where e.user_id=auth.uid() and p.role='student' and c.status='published'
$$;
create function public.enroll_in_course(p_course_slug text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare learner uuid:=auth.uid(); course uuid;
begin
  if learner is null or not exists(select 1 from public.profiles where id=learner and role='student') then
    raise exception 'Student account required' using errcode='42501';
  end if;
  select id into course from public.courses where slug=p_course_slug and status='published';
  if course is null then raise exception 'Published course unavailable'; end if;
  insert into public.course_enrollments(user_id,course_id) values(learner,course) on conflict do nothing;
  return jsonb_build_object('enrolled',true,'course_slug',p_course_slug);
end $$;
create function public.unenroll_from_course(p_course_slug text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare learner uuid:=auth.uid(); course uuid;
begin
  if learner is null or not exists(select 1 from public.profiles where id=learner and role='student') then
    raise exception 'Student account required' using errcode='42501';
  end if;
  select id into course from public.courses where slug=p_course_slug and status='published';
  if course is null then raise exception 'Published course unavailable'; end if;
  delete from public.course_enrollments where user_id=learner and course_id=course;
  return jsonb_build_object('enrolled',false,'course_slug',p_course_slug);
end $$;

create or replace function public.start_quiz_attempt(p_topic_id uuid,p_mode public.quiz_mode default 'practice',p_attempt_id uuid default null,p_timed boolean default false) returns jsonb
language plpgsql security invoker set search_path=public as $$
begin
  if auth.uid() is not null and not exists(select 1 from public.topics t join public.modules m on m.id=t.module_id
    join public.course_enrollments e on e.course_id=m.course_id and e.user_id=auth.uid() where t.id=p_topic_id) then
    raise exception 'Enroll in this course before starting an assessment' using errcode='42501';
  end if;
  return private.start_quiz_attempt(p_topic_id,p_mode,p_attempt_id,p_timed);
end $$;
create or replace function public.start_practice_session(p_topic_id uuid,p_length integer,p_attempt_id uuid default null) returns jsonb
language plpgsql security invoker set search_path=public as $$
begin
  if not exists(select 1 from public.topics t join public.modules m on m.id=t.module_id
    join public.course_enrollments e on e.course_id=m.course_id and e.user_id=auth.uid() where t.id=p_topic_id) then
    raise exception 'Enroll in this course before starting practice' using errcode='42501';
  end if;
  return private.start_practice_session(p_topic_id,p_length,p_attempt_id);
end $$;
revoke all on function private.step9_topics() from public,anon,authenticated,service_role;
grant execute on function private.step9_topics() to authenticated;
revoke all on function public.get_my_enrollments(),public.enroll_in_course(text),public.unenroll_from_course(text) from public,anon,service_role;
grant execute on function public.get_my_enrollments(),public.enroll_in_course(text),public.unenroll_from_course(text) to authenticated;
commit;
notify pgrst,'reload schema';
