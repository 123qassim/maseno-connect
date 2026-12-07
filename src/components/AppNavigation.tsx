"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";
import { usePublicProfiles } from "@/src/lib/usePublicProfiles";

type InboxUnreadCount = {
  unread_count: number;
};

function createHydrationStore() {
  let hydrated = false;
  const listeners = new Set<() => void>();

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (!hydrated) {
        hydrated = true;
        queueMicrotask(() => listeners.forEach((notify) => notify()));
      }
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return hydrated;
    },
    getServerSnapshot() {
      return false;
    },
  };
}

const accountHydration = createHydrationStore();
const navigationHydration = createHydrationStore();

const navigation = [
  { label: "Home", href: "/", icon: "⌂" },
  { label: "Search", href: "/browse", icon: "⌕" },
  { label: "Rooms", href: "/rooms", icon: "🏠" },
  { label: "Services", href: "/services", icon: "🧰" },
  { label: "Places", href: "/places", icon: "📍" },
  { label: "Pulse", href: "/pulse", icon: "📣" },
  { label: "Post", href: "/post", icon: "＋" },
  { label: "Alerts", href: "/alerts", icon: "♡" },
  { label: "Chat", href: "/messages", icon: "✉" },
  { label: "Profile", href: "/dashboard#profile", icon: "♙" },
];

export default function AppNavigation() {
  const { user, loading } = useAuth();
  const publicProfiles = usePublicProfiles(user ? [user.id] : []);
  const mounted = useSyncExternalStore(
    accountHydration.subscribe,
    accountHydration.getSnapshot,
    accountHydration.getServerSnapshot,
  );
  const [unreadState, setUnreadState] = useState<{ userId: string; count: number } | null>(null);
  const currentProfile = user ? publicProfiles[user.id] : undefined;
  const fullName = currentProfile?.full_name ?? (user?.user_metadata?.full_name as string | undefined);
  const avatarUrl = currentProfile?.avatar_url;
  const displayName = fullName || user?.email?.split("@")[0] || "Account";
  const unreadCount = unreadState && user && unreadState.userId === user.id ? unreadState.count : 0;
  const initials = displayName
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    if (!user) return;

    let active = true;
    const refresh = async () => {
      const { data, error } = await supabase.rpc("get_my_chat_inbox");
      if (!active) return;
      if (error) {
        console.error("Could not load unread chat count:", error);
        return;
      }

      const conversations = (data ?? []) as InboxUnreadCount[];
      setUnreadState({
        userId: user.id,
        count: conversations.reduce((total, conversation) => total + Number(conversation.unread_count || 0), 0),
      });
    };
    const channel = supabase
      .channel(`chat-navigation:${user.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => {
        void refresh();
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations" }, () => {
        void refresh();
      })
      .subscribe();
    const onReadStateChanged = () => void refresh();

    void refresh();
    window.addEventListener("chat-read-state-changed", onReadStateChanged);
    return () => {
      active = false;
      window.removeEventListener("chat-read-state-changed", onReadStateChanged);
      void supabase.removeChannel(channel);
    };
  }, [user]);

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-emerald-600 text-sm font-black text-white">M</span>
            <span className="text-base font-black tracking-tight text-slate-900">Maseno Connect</span>
          </Link>
          <Suspense fallback={null}>
            <NavigationMenus authenticated={Boolean(user)} unreadCount={unreadCount} />
          </Suspense>
          {!mounted || loading ? (
            <span className="size-9 animate-pulse rounded-full bg-slate-100" aria-label="Loading account" />
          ) : user ? (
            <Link href="/dashboard#profile" className="flex items-center gap-2 rounded-full pl-2 text-right">
              {avatarUrl ? (
                <Image src={avatarUrl} alt="" width={36} height={36} unoptimized className="size-9 rounded-full object-cover" />
              ) : (
                <span className="grid size-9 place-items-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">{initials}</span>
              )}
              <span className="hidden max-w-28 truncate text-sm font-semibold text-slate-700 sm:block">{displayName}</span>
            </Link>
          ) : (
            <Link href="/signin" className="rounded-full border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:border-emerald-600 hover:text-emerald-700">
              Sign in
            </Link>
          )}
        </div>
      </header>
    </>
  );
}

function NavigationMenus({ authenticated, unreadCount }: { authenticated: boolean; unreadCount: number }) {
  const pathname = usePathname();
  const hydrated = useSyncExternalStore(
    navigationHydration.subscribe,
    navigationHydration.getSnapshot,
    navigationHydration.getServerSnapshot,
  );
  const visibleNavigation = navigation.filter((item) => item.href !== "/messages" || (hydrated && authenticated));
  const visibleUnreadCount = hydrated ? unreadCount : 0;

  return (
    <>
      <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
        {visibleNavigation.map((item) => (
          <Link
            key={item.label}
            href={item.href}
            className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${
              item.href === "/messages"
                ? pathname.startsWith("/messages")
                  ? "bg-emerald-50 text-emerald-700"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                : pathname === item.href.split("#")[0]
                ? "bg-emerald-50 text-emerald-700"
                : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            <span>{item.label}</span>
            {item.href === "/messages" && visibleUnreadCount > 0 && (
              <span className="ml-1 inline-grid min-w-5 place-items-center rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white" aria-label={`${visibleUnreadCount} unread messages`}>
                {visibleUnreadCount > 99 ? "99+" : visibleUnreadCount}
              </span>
            )}
          </Link>
        ))}
      </nav>

      <nav className="fixed inset-x-0 bottom-0 z-30 overflow-x-auto border-t border-slate-200 bg-white/95 px-3 py-2.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] backdrop-blur md:hidden" aria-label="Mobile navigation">
        <div className="mx-auto flex w-max min-w-full items-center justify-around">
          {visibleNavigation.map((item) => {
            const isActive = item.href === "/pulse" || item.href === "/messages"
              ? pathname.startsWith(item.href)
              : pathname === item.href.split("#")[0];
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`relative flex min-h-11 w-11 flex-none flex-col items-center justify-center gap-0.5 rounded-xl px-0 py-1 text-[9px] font-semibold sm:text-[10px] ${
                  isActive ? "text-emerald-700" : "text-slate-400"
                }`}
              >
                <span className="text-xl leading-5" aria-hidden="true">{item.icon}</span>
                {item.href === "/messages" && visibleUnreadCount > 0 && (
                  <span className="absolute right-0 top-0 grid min-w-4 place-items-center rounded-full bg-emerald-600 px-1 text-[9px] font-bold leading-4 text-white" aria-label={`${unreadCount} unread messages`}>
                    {visibleUnreadCount > 99 ? "99+" : visibleUnreadCount}
                  </span>
                )}
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
