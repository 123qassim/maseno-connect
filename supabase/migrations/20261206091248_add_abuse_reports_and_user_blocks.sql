create table public.abuse_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_listing_id uuid,
  reported_user_id uuid,
  reason text not null check (reason in ('scam', 'harassment', 'inappropriate', 'unsafe', 'other')),
  details text check (details is null or char_length(details) <= 1000),
  status text not null default 'open'
    check (status in ('open', 'in_review', 'resolved', 'dismissed')),
  moderator_note text check (moderator_note is null or char_length(moderator_note) <= 1000),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint abuse_reports_single_target
    check (num_nonnulls(reported_listing_id, reported_user_id) = 1),
  constraint abuse_reports_not_self
    check (reported_user_id is null or reported_user_id <> reporter_id)
);

create index abuse_reports_status_created_at_idx
  on public.abuse_reports (status, created_at desc);

alter table public.abuse_reports enable row level security;
revoke all on public.abuse_reports from anon, authenticated;
grant select on public.abuse_reports to authenticated;
grant select, insert, update on public.abuse_reports to service_role;

create policy "Users can view own abuse reports"
  on public.abuse_reports for select
  using (reporter_id = (select auth.uid()));

create table public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_user_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_user_id)
);

create index user_blocks_blocked_user_id_idx
  on public.user_blocks (blocked_user_id);

alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated;
grant select on public.user_blocks to anon, authenticated;
grant insert (blocker_id, blocked_user_id), delete on public.user_blocks to authenticated;
grant select on public.user_blocks to service_role;

create policy "Users can view own blocks"
  on public.user_blocks for select
  using (blocker_id = (select auth.uid()));

create policy "Users can block other accounts"
  on public.user_blocks for insert
  with check (blocker_id = (select auth.uid()));

create policy "Users can unblock accounts"
  on public.user_blocks for delete
  using (blocker_id = (select auth.uid()));

drop policy if exists "Public listings are viewable" on public.listings;
create policy "Public listings are viewable"
  on public.listings for select
  using (
    (select auth.uid()) is null
    or not exists (
      select 1
      from public.user_blocks
      where blocker_id = (select auth.uid())
        and blocked_user_id = listings.owner_id
    )
  );
