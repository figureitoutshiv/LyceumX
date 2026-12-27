begin;

create policy course_enrollments_read_own
on public.course_enrollments
for select
to authenticated
using (user_id=auth.uid());

grant select on public.course_enrollments to authenticated;

commit;
notify pgrst,'reload schema';
