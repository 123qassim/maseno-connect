"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";

type ConversationSummary = {
  conversation_id: string;
  listing_id: string;
  listing_title: string;
  listing_type: string;
  listing_image: string | null;
  other_user_name: string;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
};

export default function MessagesPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/signin");
  }, [authLoading, router, user]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadConversations() {
      const { data, error: queryError } = await supabase.rpc("get_my_chat_inbox");
      if (!active) return;
      if (queryError) setError("We couldn't load your chats. Please try again.");
      else setConversations((data ?? []) as ConversationSummary[]);
      setLoading(false);
    }

    void loadConversations();
    const channel = supabase
      .channel(`chat-inbox:${user.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversations" }, () => {
        void loadConversations();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations" }, () => {
        void loadConversations();
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => {
        void loadConversations();
      })
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [user]);

  if (authLoading || !user) {
    return <main className="grid min-h-screen place-items-center bg-[#f8faf9] text-sm text-slate-500">Checking your account...</main>;
  }

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <section className="mx-auto max-w-2xl">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">Your conversations</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight">Messages</h1>
        <p className="mt-2 text-sm text-slate-500">Chat with students about their listings. WhatsApp contact is still available on each listing.</p>

        {error && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {loading && <p className="mt-8 text-sm text-slate-500">Loading conversations...</p>}
        {!loading && !error && conversations.length === 0 && (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center sm:p-10">
            <p className="font-bold">No conversations yet</p>
            <p className="mt-2 text-sm text-slate-500">Open a listing and choose “Chat in app” to start a conversation.</p>
            <Link href="/browse" className="mt-5 inline-flex rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white">Browse listings</Link>
          </div>
        )}

        <div className="mt-6 space-y-3">
          {conversations.map((conversation) => (
            <Link
              key={conversation.conversation_id}
              href={`/messages/${conversation.conversation_id}`}
              className="flex min-w-0 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-emerald-300"
            >
              {conversation.listing_image ? (
                <Image src={conversation.listing_image} alt="" width={56} height={56} unoptimized className="size-14 shrink-0 rounded-xl bg-slate-100 object-cover" />
              ) : (
                <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-emerald-50 text-xl text-emerald-700" aria-hidden="true">✦</span>
              )}
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center justify-between gap-1">
                  <span className="truncate font-bold">{conversation.other_user_name}</span>
                  {conversation.last_message_at && <span className="text-xs text-slate-400">{new Date(conversation.last_message_at).toLocaleDateString()}</span>}
                </span>
                <span className="mt-0.5 flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-semibold text-slate-700">{conversation.listing_title}</span>
                  {conversation.unread_count > 0 && (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-[10px] font-bold text-white" aria-label={`${conversation.unread_count} unread messages`}>
                      {conversation.unread_count > 99 ? "99+" : conversation.unread_count}
                    </span>
                  )}
                </span>
                <span className={`mt-1 block truncate text-sm ${conversation.unread_count > 0 ? "font-semibold text-slate-800" : "text-slate-500"}`}>
                  {conversation.last_message ?? `About this ${conversation.listing_type} listing`}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
