create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_listing_buyer_unique unique (listing_id, buyer_id),
  constraint conversations_distinct_participants check (buyer_id <> seller_id)
);

create index conversations_buyer_created_at_idx
  on public.conversations (buyer_id, created_at desc);
create index conversations_seller_created_at_idx
  on public.conversations (seller_id, created_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index messages_conversation_created_at_idx
  on public.messages (conversation_id, created_at, id);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

revoke all on public.conversations, public.messages from public, anon, authenticated;
grant select on public.conversations to authenticated;
grant select, insert on public.messages to authenticated;

create function public.can_access_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    where c.id = p_conversation_id
      and (
        c.buyer_id = (select auth.uid())
        or c.seller_id = (select auth.uid())
      )
      and not exists (
        select 1
        from public.user_blocks b
        where
          (b.blocker_id = c.buyer_id and b.blocked_user_id = c.seller_id)
          or (b.blocker_id = c.seller_id and b.blocked_user_id = c.buyer_id)
      )
  );
$$;

revoke all on function public.can_access_conversation(uuid) from public, anon, authenticated;
grant execute on function public.can_access_conversation(uuid) to authenticated;

create function public.create_or_get_listing_conversation(p_listing_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_buyer_id uuid := (select auth.uid());
  v_seller_id uuid;
  v_listing_status text;
  v_conversation_id uuid;
begin
  if v_buyer_id is null then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;

  select l.owner_id, l.status
    into v_seller_id, v_listing_status
  from public.listings l
  where l.id = p_listing_id;

  if not found or v_seller_id is null then
    raise exception using errcode = 'P0002', message = 'Listing not found';
  end if;

  if v_seller_id = v_buyer_id then
    raise exception using errcode = '22023', message = 'You cannot start a chat on your own listing';
  end if;

  if exists (
    select 1
    from public.user_blocks b
    where
      (b.blocker_id = v_buyer_id and b.blocked_user_id = v_seller_id)
      or (b.blocker_id = v_seller_id and b.blocked_user_id = v_buyer_id)
  ) then
    raise exception using errcode = '42501', message = 'Chat is unavailable for this account';
  end if;

  select c.id
    into v_conversation_id
  from public.conversations c
  where c.listing_id = p_listing_id
    and c.buyer_id = v_buyer_id;

  if v_conversation_id is not null then
    return v_conversation_id;
  end if;

  if v_listing_status is distinct from 'active' then
    raise exception using errcode = '22023', message = 'This listing is not accepting new chats';
  end if;

  insert into public.conversations (listing_id, buyer_id, seller_id)
  values (p_listing_id, v_buyer_id, v_seller_id)
  on conflict (listing_id, buyer_id) do nothing
  returning id into v_conversation_id;

  if v_conversation_id is null then
    select c.id
      into v_conversation_id
    from public.conversations c
    where c.listing_id = p_listing_id
      and c.buyer_id = v_buyer_id;
  end if;

  return v_conversation_id;
end;
$$;

revoke all on function public.create_or_get_listing_conversation(uuid) from public, anon, authenticated;
grant execute on function public.create_or_get_listing_conversation(uuid) to authenticated;

create function public.get_my_chat_inbox()
returns table (
  conversation_id uuid,
  listing_id uuid,
  listing_title text,
  listing_type text,
  listing_image text,
  other_user_name text,
  last_message text,
  last_message_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    c.listing_id,
    l.title,
    l.type,
    (l.images)[1],
    coalesce(nullif(btrim(other_profile.full_name), ''), 'Maseno student'),
    latest_message.body,
    latest_message.created_at
  from public.conversations c
  join public.listings l on l.id = c.listing_id
  left join public.profiles other_profile
    on other_profile.id = case
      when c.buyer_id = (select auth.uid()) then c.seller_id
      else c.buyer_id
    end
  left join lateral (
    select m.body, m.created_at
    from public.messages m
    where m.conversation_id = c.id
    order by m.created_at desc, m.id desc
    limit 1
  ) latest_message on true
  where
    (c.buyer_id = (select auth.uid()) or c.seller_id = (select auth.uid()))
    and not exists (
      select 1
      from public.user_blocks b
      where
        (b.blocker_id = c.buyer_id and b.blocked_user_id = c.seller_id)
        or (b.blocker_id = c.seller_id and b.blocked_user_id = c.buyer_id)
    )
  order by coalesce(latest_message.created_at, c.created_at) desc
  limit 100;
$$;

revoke all on function public.get_my_chat_inbox() from public, anon, authenticated;
grant execute on function public.get_my_chat_inbox() to authenticated;

create policy "Chat participants can view their conversations"
  on public.conversations for select
  to authenticated
  using (public.can_access_conversation(id));

create policy "Chat participants can view messages"
  on public.messages for select
  to authenticated
  using (public.can_access_conversation(conversation_id));

create policy "Chat participants can send messages"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.can_access_conversation(conversation_id)
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversations'
  ) then
    execute 'alter publication supabase_realtime add table public.conversations';
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
end;
$$;
