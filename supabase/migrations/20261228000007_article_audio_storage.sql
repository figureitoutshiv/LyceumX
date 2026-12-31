begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('article-audio','article-audio',true,52428800,
  array['audio/mpeg','audio/mp3','audio/mp4','audio/x-m4a','audio/aac','audio/wav','audio/x-wav','audio/ogg','audio/webm','audio/flac'])
on conflict(id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy "Published article audio is readable"
on storage.objects for select to anon,authenticated
using (bucket_id='article-audio');

create policy "Admins upload article audio"
on storage.objects for insert to authenticated
with check (bucket_id='article-audio' and public.is_admin());

create policy "Admins update article audio"
on storage.objects for update to authenticated
using (bucket_id='article-audio' and public.is_admin())
with check (bucket_id='article-audio' and public.is_admin());

create policy "Admins delete article audio"
on storage.objects for delete to authenticated
using (bucket_id='article-audio' and public.is_admin());

commit;
