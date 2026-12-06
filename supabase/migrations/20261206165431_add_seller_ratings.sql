create table public.seller_ratings (
  listing_id uuid not null references public.listings(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (listing_id, reviewer_id),
  constraint seller_ratings_no_self_rating check (reviewer_id <> seller_id)
);

create index seller_ratings_seller_id_idx
  on public.seller_ratings (seller_id);

alter table public.seller_ratings enable row level security;

revoke all on public.seller_ratings from public, anon, authenticated;
grant select, insert on public.seller_ratings to authenticated;

create policy "Users can view their own seller ratings"
  on public.seller_ratings for select
  to authenticated
  using (reviewer_id = (select auth.uid()));

create policy "Chat participants can rate listing sellers"
  on public.seller_ratings for insert
  to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and seller_id <> (select auth.uid())
    and exists (
      select 1
      from public.listings l
      join public.conversations c on c.listing_id = l.id
      where l.id = seller_ratings.listing_id
        and l.owner_id = seller_ratings.seller_id
        and l.type in ('item', 'room', 'service', 'place')
        and c.buyer_id = (select auth.uid())
        and c.seller_id = l.owner_id
        and private.can_access_conversation(c.id)
    )
  );

create function public.get_seller_rating_summaries(p_seller_ids uuid[])
returns table (
  seller_id uuid,
  average_rating numeric,
  rating_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.seller_id,
    round(avg(r.rating)::numeric, 1),
    count(*)::integer
  from public.seller_ratings r
  join public.listings l on l.id = r.listing_id
  where r.seller_id = any(coalesce(p_seller_ids, array[]::uuid[]))
    and l.owner_id = r.seller_id
    and l.type in ('item', 'room', 'service', 'place')
  group by r.seller_id;
$$;

revoke all on function public.get_seller_rating_summaries(uuid[]) from public, anon, authenticated;
grant execute on function public.get_seller_rating_summaries(uuid[]) to anon, authenticated;
