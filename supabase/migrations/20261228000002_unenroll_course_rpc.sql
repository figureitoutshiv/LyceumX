begin;

create or replace function public.unenroll_from_course(p_course_slug text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
  learner uuid:=auth.uid();
  course uuid;
begin
  if learner is null or not exists(
    select 1 from public.profiles where id=learner and role='student'
  ) then
    raise exception 'Student account required' using errcode='42501';
  end if;

  select id into course from public.courses
    where slug=p_course_slug and status='published';
  if course is null then raise exception 'Published course unavailable'; end if;

  delete from public.course_enrollments
    where user_id=learner and course_id=course;
  return jsonb_build_object('enrolled',false,'course_slug',p_course_slug);
end $$;

revoke all on function public.unenroll_from_course(text) from public,anon,service_role;
grant execute on function public.unenroll_from_course(text) to authenticated;

commit;
notify pgrst,'reload schema';
