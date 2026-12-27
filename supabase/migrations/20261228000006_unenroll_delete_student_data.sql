begin;

drop function if exists public.unenroll_from_course(text);
create function public.unenroll_from_course(p_course_slug text, p_delete_data boolean default true)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  learner uuid:=auth.uid();
  course uuid;
begin
  if learner is null or not exists(select 1 from public.profiles where id=learner and role='student') then
    raise exception 'Student account required' using errcode='42501';
  end if;
  select c.id into course from public.courses c where c.slug=p_course_slug and c.status='published';
  if course is null then raise exception 'Published course unavailable'; end if;

  if p_delete_data then
    delete from public.review_items r where r.user_id=learner and r.source_version_id in (
      select av.id from public.activity_versions av join public.topics t on t.id=av.topic_id
      join public.modules m on m.id=t.module_id where m.course_id=course);
    delete from public.quiz_attempts a where a.user_id=learner and a.activity_version_id in (
      select av.id from public.activity_versions av join public.topics t on t.id=av.topic_id
      join public.modules m on m.id=t.module_id where m.course_id=course);
    delete from public.code_drafts d where d.user_id=learner and d.challenge_id in (
      select ch.id from public.code_challenges ch join public.activity_versions av on av.id=ch.activity_version_id
      join public.topics t on t.id=av.topic_id join public.modules m on m.id=t.module_id where m.course_id=course);
    delete from public.code_submissions s where s.user_id=learner and s.challenge_id in (
      select ch.id from public.code_challenges ch join public.activity_versions av on av.id=ch.activity_version_id
      join public.topics t on t.id=av.topic_id join public.modules m on m.id=t.module_id where m.course_id=course);
    delete from public.debug_events e where e.user_id=learner and e.challenge_id in (
      select ch.id from public.code_challenges ch join public.activity_versions av on av.id=ch.activity_version_id
      join public.topics t on t.id=av.topic_id join public.modules m on m.id=t.module_id where m.course_id=course);
    delete from public.activity_progress p where p.user_id=learner and p.topic_id in (
      select t.id from public.topics t join public.modules m on m.id=t.module_id where m.course_id=course);
  end if;
  delete from public.course_enrollments where user_id=learner and course_id=course;
  return jsonb_build_object('enrolled',false,'course_slug',p_course_slug,'student_data_deleted',p_delete_data);
end $$;

revoke all on function public.unenroll_from_course(text,boolean) from public,anon,service_role;
grant execute on function public.unenroll_from_course(text,boolean) to authenticated;
commit;
notify pgrst,'reload schema';
