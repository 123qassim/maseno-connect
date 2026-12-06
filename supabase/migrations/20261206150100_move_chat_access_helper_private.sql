create schema if not exists private;

grant usage on schema private to authenticated;

create function private.can_access_conversation(p_conversation_id uuid)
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

revoke all on function private.can_access_conversation(uuid) from public, anon, authenticated;
grant execute on function private.can_access_conversation(uuid) to authenticated;

drop policy "Chat participants can view their conversations" on public.conversations;
drop policy "Chat participants can view messages" on public.messages;
drop policy "Chat participants can send messages" on public.messages;

create policy "Chat participants can view their conversations"
  on public.conversations for select
  to authenticated
  using (private.can_access_conversation(id));

create policy "Chat participants can view messages"
  on public.messages for select
  to authenticated
  using (private.can_access_conversation(conversation_id));

create policy "Chat participants can send messages"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and private.can_access_conversation(conversation_id)
  );

drop function public.can_access_conversation(uuid);
