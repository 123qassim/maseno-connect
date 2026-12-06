create table if not exists public.pulse_upvotes (
  report_id uuid not null references public.pulse_reports(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  constraint pulse_upvotes_report_user_unique unique (report_id, user_id)
);

alter table public.pulse_upvotes enable row level security;

grant select on public.pulse_upvotes to anon, authenticated;
grant insert, delete on public.pulse_upvotes to authenticated;
grant update on public.pulse_reports to authenticated;

drop policy if exists "Pulse upvotes are publicly viewable" on public.pulse_upvotes;
create policy "Pulse upvotes are publicly viewable"
  on public.pulse_upvotes for select
  using (true);

drop policy if exists "Users can add own pulse upvotes" on public.pulse_upvotes;
create policy "Users can add own pulse upvotes"
  on public.pulse_upvotes for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove own pulse upvotes" on public.pulse_upvotes;
create policy "Users can remove own pulse upvotes"
  on public.pulse_upvotes for delete
  using (auth.uid() = user_id);

drop policy if exists "Reporters can update own pulse reports" on public.pulse_reports;
create policy "Reporters can update own pulse reports"
  on public.pulse_reports for update
  using (auth.uid() = reporter_id)
  with check (auth.uid() = reporter_id);
