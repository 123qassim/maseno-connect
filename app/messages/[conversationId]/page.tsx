"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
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
};

type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => {
    const timeDifference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    return timeDifference || a.id.localeCompare(b.id);
  });
}

export default function ConversationPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center bg-[#f8faf9] text-sm text-slate-500">Loading conversation...</main>}>
      <ConversationContent />
    </Suspense>
  );
}

function ConversationContent() {
  const params = useParams<{ conversationId: string }>();
  return <ConversationThread key={params.conversationId} conversationId={params.conversationId} />;
}

function ConversationThread({ conversationId }: { conversationId: string }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [conversation, setConversation] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "connected" | "disconnected">("connecting");
  const bottomRef = useRef<HTMLDivElement>(null);

  const markConversationRead = useCallback(async () => {
    const { error: readError } = await supabase.rpc("mark_chat_conversation_read", {
      p_conversation_id: conversationId,
    });
    if (readError) {
      console.error("Could not mark chat conversation as read:", readError);
      setError("We couldn't update the unread message count. Please refresh the conversation.");
      return;
    }

    window.dispatchEvent(new Event("chat-read-state-changed"));
  }, [conversationId]);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/signin");
  }, [authLoading, router, user]);

  useEffect(() => {
    if (!user || !conversationId) return;
    let active = true;

    async function loadConversation() {
      const { data: inboxData, error: inboxError } = await supabase.rpc("get_my_chat_inbox");
      if (!active) return;
      if (inboxError) {
        setError("We couldn't load this conversation. Please try again.");
        setLoading(false);
        return;
      }

      const currentConversation = ((inboxData ?? []) as ConversationSummary[])
        .find((item) => item.conversation_id === conversationId);
      if (!currentConversation) {
        setError("This conversation is unavailable. It may have been blocked or removed.");
        setLoading(false);
        return;
      }
      setConversation(currentConversation);

      const { data: messageData, error: messageError } = await supabase
        .from("messages")
        .select("id, conversation_id, sender_id, body, created_at")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(100);

      if (!active) return;
      if (messageError) setError("We couldn't load messages for this conversation.");
      else {
        setMessages((current) => mergeMessages(current, [...((messageData ?? []) as ChatMessage[])].reverse()));
        setError(null);
        setLoading(false);
        await markConversationRead();
      }
      if (!active) return;
      setLoading(false);
    }

    void loadConversation();
    return () => {
      active = false;
    };
  }, [conversationId, markConversationRead, user]);

  useEffect(() => {
    if (!user || !conversation) return;
    let active = true;
    const channel = supabase
      .channel(`chat:${conversation.conversation_id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversation.conversation_id}`,
        },
        (payload) => {
          const incomingMessage = payload.new as ChatMessage;
          setMessages((current) => mergeMessages(current, [incomingMessage]));
          if (incomingMessage.sender_id !== user.id) void markConversationRead();
        },
      )
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("connected");
          const { data, error: reloadError } = await supabase
            .from("messages")
            .select("id, conversation_id, sender_id, body, created_at")
            .eq("conversation_id", conversation.conversation_id)
            .order("created_at", { ascending: false })
            .limit(100);
          if (!active) return;
          if (reloadError) setError("Live updates are connected, but recent messages couldn't be refreshed.");
          else setMessages((current) => mergeMessages(current, [...((data ?? []) as ChatMessage[])].reverse()));
        }
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setRealtimeStatus("disconnected");
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [conversation, markConversationRead, user]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !conversation || sending) return;
    const body = draft.trim();
    if (!body) return;

    setSending(true);
    setError(null);
    const { data, error: sendError } = await supabase
      .from("messages")
      .insert({ conversation_id: conversation.conversation_id, sender_id: user.id, body })
      .select("id, conversation_id, sender_id, body, created_at")
      .single();

    if (sendError) {
      setError("Your message couldn't be sent. This conversation may no longer be available.");
    } else {
      setMessages((current) => mergeMessages(current, [data as ChatMessage]));
      setDraft("");
    }
    setSending(false);
  }

  if (authLoading || !user) {
    return <main className="grid min-h-screen place-items-center bg-[#f8faf9] text-sm text-slate-500">Checking your account...</main>;
  }

  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-[#f8faf9] px-3 pb-28 pt-5 text-slate-900 sm:px-5 sm:pt-8">
      <section className="mx-auto flex h-[min(78vh,760px)] min-h-[420px] max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-4 py-4 sm:px-6">
          <Link href="/messages" className="text-xs font-semibold text-emerald-700">← All messages</Link>
          {conversation ? (
            <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h1 className="truncate text-lg font-black">{conversation.other_user_name}</h1>
                <Link href={`/listing/${conversation.listing_id}`} className="block truncate text-sm text-slate-500 hover:text-emerald-700">{conversation.listing_title}</Link>
              </div>
              <span className="text-xs text-slate-400" role="status">
                {realtimeStatus === "connected" ? "Live" : realtimeStatus === "connecting" ? "Connecting..." : "Live updates unavailable"}
              </span>
            </div>
          ) : <h1 className="mt-2 text-lg font-black">Conversation</h1>}
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto bg-[#f8faf9] px-3 py-4 sm:px-6">
          {loading && <p className="py-8 text-center text-sm text-slate-500">Loading conversation...</p>}
          {!loading && !error && messages.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Start the conversation with a message.</p>}
          {messages.map((message) => {
            const ownMessage = message.sender_id === user.id;
            return (
              <div key={message.id} className={`flex ${ownMessage ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2.5 sm:max-w-[75%] ${ownMessage ? "rounded-br-md bg-emerald-600 text-white" : "rounded-bl-md border border-slate-200 bg-white text-slate-800"}`}>
                  <p className="whitespace-pre-wrap text-sm leading-6">{message.body}</p>
                  <time className={`mt-1 block text-right text-[10px] ${ownMessage ? "text-emerald-100" : "text-slate-400"}`} dateTime={message.created_at}>
                    {new Date(message.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </time>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {error && <p role="alert" className="mx-3 mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 sm:mx-5">{error}</p>}

        {conversation && (
          <form onSubmit={sendMessage} className="flex items-end gap-2 border-t border-slate-100 p-3 sm:gap-3 sm:p-4">
            <label className="sr-only" htmlFor="chat-message">Message</label>
            <textarea
              id="chat-message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={4000}
              rows={2}
              placeholder="Write a message..."
              className="max-h-32 min-h-12 flex-1 resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10"
              disabled={sending}
            />
            <button type="submit" disabled={sending || !draft.trim()} className="min-h-12 shrink-0 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
              {sending ? "Sending..." : "Send"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
