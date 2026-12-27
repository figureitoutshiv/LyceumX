begin;

create or replace function public.prepare_new_quiz_attempt(
  p_topic_id uuid,
  p_delete_history boolean default true
) returns jsonb
language plpgsql security definer set search_path=public as $$
declare
  learner uuid:=auth.uid();
  version_id uuid;
  attempt_ids uuid[];
begin
  if learner is null or not exists(select 1 from public.profiles where id=learner and role='student') then
    raise exception 'Student account required' using errcode='42501';
  end if;
  if not exists(select 1 from public.topics t join public.modules m on m.id=t.module_id
    join public.course_enrollments e on e.course_id=m.course_id and e.user_id=learner where t.id=p_topic_id) then
    raise exception 'Enroll in this course before starting an assessment' using errcode='42501';
  end if;
  select v.id into version_id from public.activity_versions v
    where v.topic_id=p_topic_id and v.type='quiz' and v.state='published'
      and private.is_public_activity(v.id);
  if version_id is null then raise exception 'Published quiz unavailable'; end if;

  select coalesce(array_agg(a.id),'{}'::uuid[]) into attempt_ids
  from public.quiz_attempts a
    join public.activity_versions av on av.id=a.activity_version_id
  where a.user_id=learner and av.topic_id=p_topic_id and av.type='quiz'
    and (p_delete_history or a.status='in_progress');
  delete from public.review_items r where r.user_id=learner and r.source_type='quiz'
    and r.last_attempt_id=any(attempt_ids);
  delete from public.quiz_attempts where id=any(attempt_ids) and user_id=learner;
  return jsonb_build_object('cleared',true,'deleted_attempts',coalesce(array_length(attempt_ids,1),0));
end $$;

revoke all on function public.prepare_new_quiz_attempt(uuid,boolean) from public,anon,service_role;
grant execute on function public.prepare_new_quiz_attempt(uuid,boolean) to authenticated;

commit;
notify pgrst,'reload schema';
