"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";

type VerificationRequest = {
  id: string;
  user_id: string;
  document_type: "maseno_student_id" | "national_id";
  status: "pending" | "ai_matched" | "approved" | "rejected";
  moderator_note: string | null;
  created_at: string;
  document_url: string;
  full_name: string | null;
  admission_number: string | null;
};

type Filter = "pending" | "ai_matched" | "approved" | "rejected" | "all";

export default function IdentityVerificationsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [requests, setRequests] = useState<VerificationRequest[]>([]);
  const [filter, setFilter] = useState<Filter>("pending");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/signin");
  }, [authLoading, router, user]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadRequests() {
      setLoading(true);
      setError(null);
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) throw new Error("Sign in again to view identity reviews.");

        const response = await fetch("/api/moderation/identity-verification", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const result: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(readError(result, "Could not load identity reviews."));
        if (!active || !isRequestList(result)) return;
        setRequests(result.requests);
        setNotes(Object.fromEntries(result.requests.map((request) => [request.id, request.moderator_note ?? ""])));
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load identity reviews.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadRequests();
    return () => {
      active = false;
    };
  }, [user]);

  const visibleRequests = useMemo(
    () => requests.filter((request) => filter === "all" || request.status === filter),
    [filter, requests],
  );

  async function saveReview(requestId: string, status: "approved" | "rejected") {
    setBusyId(requestId);
    setError(null);
    setNotice(null);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setError("Sign in again to save this review.");
      setBusyId(null);
      return;
    }

    try {
      const response = await fetch("/api/moderation/identity-verification", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, status, moderatorNote: notes[requestId] ?? "" }),
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(readError(result, "Could not save this review."));
      setRequests((current) => current.map((request) => request.id === requestId
        ? { ...request, status, moderator_note: notes[requestId]?.trim() || null }
        : request));
      setNotice("ID review saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this review.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <section className="mx-auto max-w-4xl">
        <Link href="/admin/reports" className="text-sm font-semibold text-emerald-700">← Report queue</Link>
        <header className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Trust &amp; safety</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight">ID review queue</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">ID images are sensitive. Review them only for this request and do not download or share them. Moderator approval is an app review, not a registry verification.</p>
          </div>
          <label className="text-sm font-semibold text-slate-600">
            Show
            <select value={filter} onChange={(event) => setFilter(event.target.value as Filter)} className="ml-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
              <option value="pending">Pending</option>
              <option value="ai_matched">AI text matched</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="all">All</option>
            </select>
          </label>
        </header>

        {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

        {loading ? <p className="mt-8 text-sm text-slate-500">Loading ID reviews...</p>
          : visibleRequests.length === 0 ? <p className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No ID requests in this queue.</p>
            : <div className="mt-6 space-y-4">
              {visibleRequests.map((request) => (
                <article key={request.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold">{request.document_type === "maseno_student_id" ? "Maseno University student ID" : "National ID"}</p>
                      <p className="mt-1 text-xs text-slate-500">Submitted {formatTimestamp(request.created_at)} · Account {request.user_id.slice(0, 8)}</p>
                      <p className="mt-2 text-sm text-slate-700">Profile name: {request.full_name || "Not set"}</p>
                      {request.document_type === "maseno_student_id" && <p className="text-sm text-slate-700">Admission number: {request.admission_number || "Not set"}</p>}
                    </div>
                    <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-800">{request.status === "ai_matched" ? "AI text match" : request.status}</span>
                  </div>

                  <a href={request.document_url} target="_blank" rel="noreferrer" className="mt-4 inline-block overflow-hidden rounded-xl border border-slate-200">
                    <Image src={request.document_url} alt="Private ID document preview" width={360} height={240} unoptimized className="max-h-60 w-auto object-contain" />
                  </a>
                  <p className="mt-1 text-xs text-slate-500">Temporary private preview link; it expires after one minute.</p>

                  <label className="mt-4 block text-sm font-semibold">
                    Moderator note (optional)
                    <textarea value={notes[request.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [request.id]: event.target.value }))} maxLength={1000} rows={2} className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal outline-none focus:border-emerald-500" />
                  </label>
                  {(request.status === "pending" || request.status === "ai_matched") && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" disabled={busyId === request.id} onClick={() => void saveReview(request.id, "approved")} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                        {busyId === request.id ? "Saving..." : "Approve review"}
                      </button>
                      <button type="button" disabled={busyId === request.id} onClick={() => void saveReview(request.id, "rejected")} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50">
                        {busyId === request.id ? "Saving..." : "Reject"}
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>}
      </section>
    </main>
  );
}

function isRequestList(value: unknown): value is { requests: VerificationRequest[] } {
  return typeof value === "object" && value !== null && "requests" in value && Array.isArray(value.requests);
}

function readError(value: unknown, fallback: string) {
  if (typeof value !== "object" || value === null || !("error" in value)) return fallback;
  return typeof value.error === "string" ? value.error : fallback;
}

function formatTimestamp(value: string) {
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}
