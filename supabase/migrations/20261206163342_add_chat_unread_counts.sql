alter table public.conversations
  add column buyer_last_read_at timestamptz not null default now(),
  add column seller_last_read_at timestamptz not null default now();

drop function public.get_my_chat_inbox();

create function public.get_my_chat_inbox()
returns table (
  conversation_id uuid,
  listing_id uuid,
  listing_title text,
  listing_type text,
  listing_image text,
  other_user_name text,
  last_message text,
  last_message_at timestamptz,
  unread_count integer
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
    latest_message.created_at,
    coalesce(unread_messages.unread_count, 0)::integer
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
  left join lateral (
    select count(*) as unread_count
    from public.messages m
    where m.conversation_id = c.id
      and m.sender_id <> (select auth.uid())
      and m.created_at > case
        when c.buyer_id = (select auth.uid()) then c.buyer_last_read_at
        else c.seller_last_read_at
      end
  ) unread_messages on true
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

create function public.mark_chat_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication required';
  end if;

  if not private.can_access_conversation(p_conversation_id) then
    raise exception using errcode = '42501', message = 'Conversation is unavailable';
  end if;

  update public.conversations
  set buyer_last_read_at = statement_timestamp()
  where id = p_conversation_id and buyer_id = v_user_id;

  if not found then
    update public.conversations
    set seller_last_read_at = statement_timestamp()
    where id = p_conversation_id and seller_id = v_user_id;
  end if;

  if not found then
    raise exception using errcode = '42501', message = 'Conversation is unavailable';
  end if;
end;
$$;

revoke all on function public.mark_chat_conversation_read(uuid) from public, anon, authenticated;
grant execute on function public.mark_chat_conversation_read(uuid) to authenticated;
