-- Storage bucket for the business logo (Supabase Storage).
-- Public read so the logo can be embedded in invoice PDFs; only members can change it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('branding', 'branding', true, 2097152, array['image/png', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "members upload branding" on storage.objects
  for insert to authenticated with check (bucket_id = 'branding' and public.is_member());
create policy "members update branding" on storage.objects
  for update to authenticated using (bucket_id = 'branding' and public.is_member())
  with check (bucket_id = 'branding' and public.is_member());
create policy "members delete branding" on storage.objects
  for delete to authenticated using (bucket_id = 'branding' and public.is_member());
