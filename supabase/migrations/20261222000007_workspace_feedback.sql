-- Feedback is visible to faculty administrators. Students may submit only as themselves.
create table public.workspace_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('general', 'bug', 'idea', 'faculty_access')),
  message text not null check (char_length(btrim(message)) between 10 and 2000),
  created_at timestamptz not null default now()
);
alter table public.workspace_feedback enable row level security;
revoke all on public.workspace_feedback from public, anon, authenticated;
grant insert (user_id, category, message), select on public.workspace_feedback to authenticated;
create policy feedback_submit_own on public.workspace_feedback
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy feedback_read_admin on public.workspace_feedback
  for select to authenticated using ((select public.is_admin()));
create index workspace_feedback_created_idx on public.workspace_feedback (created_at desc);
