alter table public.profiles
  add column avatar_path text,
  add column admission_number text,
  add constraint profiles_admission_number_length
    check (admission_number is null or char_length(btrim(admission_number)) between 1 and 40);

create table public.identity_verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_type text not null
    check (document_type in ('maseno_student_id', 'national_id')),
  status text not null default 'pending'
    check (status in ('pending', 'ai_matched', 'approved', 'rejected')),
  document_path text not null unique,
  moderator_note text check (moderator_note is null or char_length(moderator_note) <= 1000),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index identity_verification_requests_user_created_idx
  on public.identity_verification_requests (user_id, created_at desc);

create unique index identity_verification_requests_one_active_per_user_idx
  on public.identity_verification_requests (user_id)
  where status in ('pending', 'ai_matched', 'approved');

alter table public.identity_verification_requests enable row level security;
revoke all on public.identity_verification_requests from public, anon, authenticated;
grant all privileges on public.identity_verification_requests to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('identity-documents', 'identity-documents', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Users can upload own profile avatars"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy "Users can update own profile avatars"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create policy "Users can delete own profile avatars"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
